# 재생 서버의 공개 배포 — ECS Fargate (절차와 값)

설계: [../plan-feature/F14_followup_fargate_deploy.md](../plan-feature/F14_followup_fargate_deploy.md). 만들면서 채운다.

- **이 문서에는 계정 번호, 액세스 키, 비밀번호를 적지 않는다**(공개 저장소다). 계정 번호가 들어가는 자리는 `<계정>`으로 쓴다.
- 리전: **서울 `ap-northeast-2`**. 계정은 무료 플랜(2026-12-13 사용자 확인).
- 만든 것은 아래 "만든 것" 표에 하나씩 더한다. 모두 내릴 때 이 표를 거꾸로 따라간다.

## 만든 것

| # | 무엇 | 이름 | 만든 날 | 켜 두기만 해도 돈이 드나 |
|---|---|---|---|---|
| 1 | 예산 알림 (Budgets) | `aid-replay-monthly` | | 아니다 |
| 2 | ECR 저장소 | `aid-replay-server` | 2026-12-15 | 저장한 양만큼(약 0.2GB, 월 약 $0.02) |
| 3 | IAM 사용자 (CLI용) | `replay-server-pusher` | 2026-12-15 | 아니다 |
| 4 | ACM 인증서 + Cloudflare 확인 레코드 | `replay.ansmoon.dev` | 2026-12-15 | 아니다(공개 인증서는 무료. 내보내기 허용만 유료) |
| 5 | CloudWatch 로그 그룹 | `/ecs/aid-replay-server` | 2026-12-15 | 쌓인 로그 양만큼(아주 적다) |
| 6 | ECS 클러스터 | `aid-replay` | 2026-12-15 | 아니다(빈 상자) |
| 7 | IAM 역할 (작업 실행용) | `ecsTaskExecutionRole` | 2026-12-15 | 아니다 |
| 8 | ECS 작업 정의 | `aid-replay-server` | 2026-12-15 | 아니다(설계도일 뿐) |
| 9 | 보안 그룹 (로드 밸런서용) | `aid-replay-alb` | 2026-12-15 | 아니다 |
| 10 | 보안 그룹 (서버용) | `aid-replay-task` | 2026-12-15 | 아니다 |
| 11 | 대상 그룹 | `aid-replay-tg` | 2026-12-15 | 아니다 |
| 12 | 로드 밸런서 (ALB) | `aid-replay-alb` | 2026-12-15 | **그렇다** — 시간당 요금 + 공인 IPv4 2개 (월 약 $16 + $7) |
| 13 | ECS 서비스 | `aid-replay-service` | 2026-12-15 | **그렇다** — Fargate 작업 1개 + 공인 IPv4 1개 (월 약 $12 + $4) |

## 1. 예산 알림

콘솔 → Billing and Cost Management → Budgets → Create budget.

- 템플릿: **Monthly cost budget**. 이름 `aid-replay-monthly`, 금액 **$60**(쇼핑몰과 합쳐 월 약 $65의 어림 아래), 받을 메일.
- 템플릿이 거는 알림: 실제 85%, 실제 100%, 예상 100%.
- **크레딧을 빼고 센다.** 크레딧이 비용을 지우면 "쓴 돈"이 0으로 보여 알림이 울리지 않는다. 예산의 고급 옵션(비용에 넣을 항목)에서 **Credits**가 빠져 있는지 본다(확인 필요: 기본값이 무엇인지 이 문서를 쓸 때 보지 못했다).
- 알림은 8 ~ 12시간 늦다. 빨리 알아야 하는 것(전송량)은 로드 밸런서를 만든 뒤 따로 경보를 건다.

## 2. ECR 저장소

콘솔 → Elastic Container Registry → (리전 서울인지 확인) → Create repository.

- Visibility **Private**, 이름 **`aid-replay-server`**. 나머지는 기본값.
- 만든 뒤 저장소 → Lifecycle policy → 규칙 하나: "Image count more than **3**" → expire. 옛 이미지가 쌓여 저장 요금이 느는 것을 막는다.
- 주소: `<계정>.dkr.ecr.ap-northeast-2.amazonaws.com/aid-replay-server`

## 3. CLI용 IAM 사용자 — ECR에 올리는 일만 한다

계정 주인(루트)의 키를 만들지 않는다. 키가 새어도 이 저장소에 이미지를 올리는 것밖에 못 하는 사용자를 만든다.

콘솔 → IAM → Users → Create user.

1. 이름 **`replay-server-pusher`**. "콘솔 접근 권한"은 주지 않는다(체크하지 않음).
2. 권한: **Attach policies directly → Create policy → JSON**에 아래를 붙이고, 정책 이름 **`replay-server-push`**. 다시 사용자 화면으로 와서 그 정책을 고른다.
3. 만든 사용자 → Security credentials → Create access key → 용도 **Command Line Interface (CLI)**.
4. 화면의 키 두 개를 **터미널에 바로** 넣는다(아래 4장). 파일이나 메모, 채팅에 남기지 않는다. 화면을 닫으면 비밀 키는 다시 볼 수 없다(잃으면 지우고 새로 만든다).

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "LoginToTheRegistry",
      "Effect": "Allow",
      "Action": "ecr:GetAuthorizationToken",
      "Resource": "*"
    },
    {
      "Sid": "PushToReplayServerOnly",
      "Effect": "Allow",
      "Action": [
        "ecr:BatchCheckLayerAvailability",
        "ecr:InitiateLayerUpload",
        "ecr:UploadLayerPart",
        "ecr:CompleteLayerUpload",
        "ecr:PutImage",
        "ecr:BatchGetImage",
        "ecr:DescribeImages",
        "ecr:DescribeRepositories"
      ],
      "Resource": "arn:aws:ecr:ap-northeast-2:*:repository/aid-replay-server"
    }
  ]
}
```

- 첫 묶음: 레지스트리에 로그인할 임시 비밀번호를 받는 권한. 이 동작은 저장소를 고를 수 없어 `*`다.
- 둘째 묶음: 서울의 `aid-replay-server` 저장소 하나에만 층을 올리고 이미지를 기록하고 읽는 권한. 계정 자리의 `*`는 계정 번호를 문서에 적지 않으려고 쓴 것이다(키가 이 계정의 것이라 다른 계정에는 닿지 않는다).
- 없는 것: 저장소 만들기 · 지우기, ECS, 로드 밸런서, 결제. 그런 일은 콘솔에서 한다.

## 4. CLI 로그인

```powershell
aws configure
#   AWS Access Key ID:     (3장의 키)
#   AWS Secret Access Key: (3장의 비밀 키)
#   Default region name:   ap-northeast-2
#   Default output format: json
aws sts get-caller-identity      # "Arn"이 ...:user/replay-server-pusher 로 끝나면 된다
```

키는 `%USERPROFILE%\.aws\credentials`에 저장된다(저장소 밖).

## 5. 이미지 올리기

(저장소 루트에서. Docker Desktop을 켠 상태)

```powershell
$REG = "<계정>.dkr.ecr.ap-northeast-2.amazonaws.com"
aws ecr get-login-password --region ap-northeast-2 | docker login --username AWS --password-stdin $REG
docker build --provenance=false --sbom=false -f apps/replay_server/Dockerfile --build-context bundles=C:/data/sets/nuscenes_replay -t "$REG/aid-replay-server:1" .
docker push "$REG/aid-replay-server:1"
```

- 태그는 올릴 때마다 1, 2, 3 … 으로 올린다(`latest`를 쓰지 않는다: 작업 정의가 어느 이미지를 쓰는지 숫자로 보이게).
- `--provenance=false --sbom=false`: 빼면 Docker가 만든 기록을 따로 붙여, 한 번 올릴 때 ECR에 항목이 3개(묶음 목록 + 본체 + 기록) 생긴다. 그러면 "3개를 넘으면 지운다" 규칙이 쓰고 있는 이미지의 본체를 지울 수 있다. 이 옵션을 주면 한 번에 하나만 생긴다(2026-12-15 첫 올리기에서 겪음).
- 첫 push는 약 191MB. 다음부터는 바뀐 층(jar 23MB)만 올라간다.

## 6. 인증서 (ACM) — `replay.ansmoon.dev`

브라우저가 `wss://replay.ansmoon.dev`에 붙으려면 HTTPS 인증서가 있어야 한다. 인증서는 로드 밸런서에 건다. 그래서 **로드 밸런서와 같은 서울 리전**에서 만든다(CloudFront용이 아니라 `us-east-1`이 아니다).

**6-1. 요청 (AWS 콘솔)**

1. 오른쪽 위 리전이 **아시아 태평양(서울)**인지 본다.
2. 위 검색창에 `Certificate Manager` → 왼쪽 **Request certificate**(또는 첫 화면의 **Request**).
3. Certificate type: **Request a public certificate** → Next.
4. Fully qualified domain name: `replay.ansmoon.dev` (한 칸만. "Add another name"은 누르지 않는다).
5. Allow export(보이면): **Disable export**. 켜면 유료 인증서가 된다.
6. Validation method: **DNS validation**.
7. Key algorithm: **RSA 2048** (기본값).
8. Tags는 비워 두고 **Request**.

**6-2. 확인 레코드 값 보기**

- Certificates 목록 → 방금 만든 것(상태 **Pending validation**)을 연다.
- **Domains** 칸에 `CNAME name`과 `CNAME value`가 있다. 둘 다 오른쪽 복사 버튼으로 복사한다.
  - name 예: `_0123abcd….replay.ansmoon.dev.`
  - value 예: `_4567efgh….xxxxxxxx.acm-validations.aws.`
- "Create records in Route 53" 버튼은 쓰지 않는다(이 도메인의 DNS는 Cloudflare에 있다).
- 이 값은 비밀이 아니다(DNS에 공개로 올라가는 값). 그래도 이 문서에는 적지 않는다.

**6-3. Cloudflare에 넣기**

1. Cloudflare 대시보드 → `ansmoon.dev` → 왼쪽 **DNS → Records** → **Add record**.
2. Type: **CNAME**.
3. Name: `CNAME name`에서 끝의 `.ansmoon.dev.`를 뺀 앞부분(예: `_0123abcd….replay`). 통째로 붙여도 Cloudflare가 도메인 부분을 알아서 떼지만, 끝에 점이 남았는지는 본다.
4. Target: `CNAME value` 전체(끝의 점은 있어도 없어도 된다).
5. Proxy status: **DNS only (회색 구름)**. 주황 구름(Proxied)이면 확인이 끝나지 않는다.
6. TTL: Auto → **Save**.

**6-4. 기다리기**

- 보통 5 ~ 30분 뒤 ACM의 상태가 **Issued**로 바뀐다. 72시간 안에 확인되지 않으면 요청이 실패로 끝난다.
- 이 확인 레코드는 **지우지 않는다.** ACM이 13개월마다 인증서를 자동으로 갱신할 때 다시 쓴다.
- `replay` 자체의 CNAME(로드 밸런서 주소로 가는 것)은 아직 넣지 않는다. 로드 밸런서를 만든 뒤 넣는다.

## 7. 로그 그룹, 클러스터, 작업 정의

셋 다 만들기만 해서는 돈이 들지 않는다. 서버가 실제로 뜨는 것은 9장(서비스)이다.

**7-1. 로그 그룹** — 서버가 화면에 찍는 글(Spring 로그)이 모이는 곳

1. 콘솔 검색 `CloudWatch` → 왼쪽 **Logs → Log groups** → **Create log group**.
2. Log group name: `/ecs/aid-replay-server`.
3. Retention setting: **1 week**. 기본값(Never expire)이면 끝없이 쌓인다.
4. Log class: **Standard** → **Create**.

**7-2. 클러스터** — 서버(작업)를 담는 빈 상자

1. 콘솔 검색 `Elastic Container Service` → 왼쪽 **Clusters** → **Create cluster**.
2. Cluster name: `aid-replay`.
3. Infrastructure: **AWS Fargate (serverless)**만 켠다(Amazon EC2 instances는 끈다).
4. Monitoring: Container Insights는 **끈다(Turned off)**. 켜면 따로 돈이 든다.
5. **Create**. 뒤에서 CloudFormation이 1 ~ 2분 돈다. 목록에 `aid-replay`가 Active로 보이면 끝.

**7-3. 작업 정의** — 어떤 이미지를, 얼마의 CPU·메모리로, 어떤 환경 변수로 띄울지 적은 설계도

ECS → 왼쪽 **Task definitions** → **Create new task definition** → **Create new task definition**(JSON 쪽이 아닌 것).

| 칸 | 값 |
|---|---|
| Task definition family | `aid-replay-server` |
| Launch type | **AWS Fargate** |
| Operating system/Architecture | **Linux/X86_64** (이미지를 x86에서 만들었다. ARM64를 고르면 뜨지 않는다) |
| Network mode | awsvpc (바꿀 수 없음) |
| CPU / Memory | **.25 vCPU** / **1 GB** (12-09 측정: 0.25 vCPU로 충분, 메모리는 141MiB 썼다) |
| Task role | 비워 둔다(서버가 AWS의 다른 서비스를 부르지 않는다) |
| Task execution role | **Create new role** (`ecsTaskExecutionRole`이 이미 있으면 그것을 고른다) — ECS가 ECR에서 이미지를 받고 로그를 쓰는 데 쓰는 역할 |

Container – 1:

| 칸 | 값 |
|---|---|
| Name | `replay-server` |
| Image URI | ECR → `aid-replay-server` → 태그 `1` 줄의 **Copy URI**로 복사한 값(`<계정>.dkr.ecr.ap-northeast-2.amazonaws.com/aid-replay-server:1`) |
| Essential container | Yes |
| Port mappings | Container port **9090**, Protocol **TCP**, App protocol **HTTP** |
| Read only root file system | 끈 채로 둔다 |
| Resource allocation limits | 비워 둔다 |

Environment variables (**Add environment variable**로 세 줄, Value type은 Value):

| Key | Value | 뜻 |
|---|---|---|
| `REPLAY_ALLOWED_ORIGINS` | `https://aidviewer.ansmoon.dev` | 이 페이지에서 연 WebSocket만 받는다 |
| `REPLAY_MAX_CONNECTIONS` | `3` | 동시에 3명까지 |
| `REPLAY_DAILY_LIMIT` | `30GB` | 하루에 보낼 수 있는 양(넘으면 그날은 재생을 멈추고 화면에 알린다) |

`REPLAY_DATA_DIR=/data`와 `TZ=Asia/Seoul`은 이미지(Dockerfile)에 들어 있어서 넣지 않는다.

Logging:

- **Use log collection** 켬 → **Amazon CloudWatch**.
- 아래 키 값 표를 이렇게 맞춘다: `awslogs-group` = `/ecs/aid-replay-server`, `awslogs-region` = `ap-northeast-2`, `awslogs-stream-prefix` = `ecs`.
- **`awslogs-create-group` 줄은 Remove로 지운다.** 로그 그룹은 7-1에서 이미 만들었고, 새로 만든 실행 역할에는 로그 그룹을 만들 권한이 없어 이 줄이 있으면 작업이 뜨다가 실패할 수 있다.

나머지(HealthCheck, Docker configuration, Storage 21GiB, Monitoring, Tags)는 그대로 두고 **Create**. `aid-replay-server:1`(Revision 1)이 생기면 끝.

## 8. 보안 그룹 둘, 대상 그룹, 로드 밸런서

길은 이렇다: 브라우저 →(443, HTTPS)→ 로드 밸런서 →(9090, HTTP)→ 서버. 로드 밸런서가 인증서로 암호를 풀고 서버에는 평문으로 넘긴다. 서버는 로드 밸런서에서 오는 것만 받는다.

모두 **기본 VPC**(계정을 만들 때 리전마다 하나씩 생긴 네트워크. 모든 서브넷이 공개)에 만든다. 기본 VPC가 없다고 나오면 멈추고 확인한다.

**8-1. 보안 그룹 둘** — 누가 어느 문으로 들어올 수 있는지 적은 방화벽 규칙

콘솔 검색 `EC2` → 왼쪽 **Network & Security → Security Groups** → **Create security group**.

첫째 (로드 밸런서용):

- Security group name: `aid-replay-alb`, Description: `replay ALB - HTTPS from anywhere`, VPC: 기본 VPC(`(default)`가 붙은 것).
- Inbound rules → **Add rule**: Type **HTTPS**, Source **Anywhere-IPv4** (`0.0.0.0/0`).
- Outbound rules: 그대로(All traffic) → **Create security group**.

둘째 (서버용):

- Security group name: `aid-replay-task`, Description: `replay server - 9090 from ALB only`, VPC: 같은 기본 VPC.
- Inbound rules → **Add rule**: Type **Custom TCP**, Port range `9090`, Source **Custom** → 칸에 `aid-replay-alb`를 쳐서 첫째 보안 그룹(`sg-…`)을 고른다. IP 주소가 아니라 보안 그룹을 고르는 것이 핵심이다: 그래야 로드 밸런서만 들어온다.
- Outbound rules: 그대로(All traffic). 서버가 ECR에서 이미지를 받고 로그를 보내려면 밖으로 나가야 한다 → **Create security group**.

**8-2. 대상 그룹** — 로드 밸런서가 손님을 넘길 서버들의 목록. 서버는 ECS가 뜰 때마다 스스로 이 목록에 넣는다

EC2 → 왼쪽 **Load Balancing → Target Groups** → **Create target group**.

| 칸 | 값 |
|---|---|
| Target type | **IP addresses** (Fargate는 서버마다 IP를 받는다. Instances를 고르면 ECS가 연결하지 못한다) |
| Target group name | `aid-replay-tg` |
| Protocol : Port | **HTTP** : `9090` |
| IP address type | IPv4 |
| VPC | 기본 VPC |
| Protocol version | **HTTP1** (WebSocket은 HTTP/1.1로 시작한다) |
| Health check protocol / path | HTTP / `/api/scenes` |

**Advanced health check settings**를 펼쳐: Healthy threshold `2`, Interval `15` 초. 나머지(Unhealthy 2, Timeout 5, Success codes 200)는 그대로. 기본값(5번 × 30초)이면 서버가 뜬 뒤 손님을 받기까지 2분 넘게 걸린다.

**Next** → Register targets 화면: 아무것도 넣지 않는다(미리 채워진 IP 줄이 있으면 Remove). → **Create target group**.

만든 뒤: 그 대상 그룹 → **Attributes** 탭 → **Edit** → **Deregistration delay**를 `300` → `30`초 → Save. 새 버전을 올릴 때 옛 서버를 5분이나 붙잡고 있지 않게.

**8-3. 로드 밸런서 (ALB)** — 인터넷에서 들어오는 문. **이것을 만드는 순간부터 시간당 요금이 붙는다**

EC2 → 왼쪽 **Load Balancing → Load Balancers** → **Create load balancer** → **Application Load Balancer**의 **Create**.

| 칸 | 값 |
|---|---|
| Load balancer name | `aid-replay-alb` |
| Scheme | **Internet-facing** |
| Load balancer IP address type | **IPv4** |
| VPC | 기본 VPC |
| Availability Zones | **ap-northeast-2a**와 **ap-northeast-2c** 두 개만 체크. 각 칸에서 서브넷은 그 영역의 기본 서브넷 하나(자동으로 골라진다). ALB는 두 곳 이상을 요구한다. 더 고르면 공인 IP가 늘어 돈이 는다 |
| Security groups | 미리 들어 있는 `default`를 **X로 빼고** `aid-replay-alb`만 넣는다 |

Listeners and routing:

- 미리 있는 `HTTP : 80` 줄의 Protocol을 **HTTPS**로 바꾼다 → Port가 `443`이 된다.
- Default action: **Forward to** → `aid-replay-tg`.
- 아래 **Secure listener settings**: Security policy는 기본값(Recommended). Default SSL/TLS server certificate: **From ACM** → `replay.ansmoon.dev`.
- (HTTP 80 리스너는 만들지 않는다. 브라우저는 `wss://`로만 온다.)

나머지는 그대로 → 오른쪽 Summary 확인 → **Create load balancer**. 상태가 Provisioning → **Active**가 되기까지 몇 분.

Active가 되면 그 로드 밸런서의 **DNS name**(`aid-replay-alb-….ap-northeast-2.elb.amazonaws.com`)을 복사해 둔다. 10장에서 Cloudflare에 넣는다. 비밀 값은 아니다. 이때 `https://<DNS name>/api/scenes`에 붙으면 인증서 이름이 달라 경고가 나고, 대상이 없어 **503**이 나와야 맞다(문은 열렸고 뒤에 서버가 아직 없다).

Idle timeout은 기본 60초 그대로 둔다. 서버가 재생 중이든 멈춰 있든 0.25초마다 시계 메시지를 보내서 연결이 쉬는 틈이 없다.

## 9. 서비스 — 서버를 실제로 띄우고, 죽으면 다시 띄운다

**이것을 만들면 서버가 뜨고 Fargate 요금이 붙는다.** 서비스는 "작업 정의 `aid-replay-server`로 서버 1대를 늘 켜 두고, 뜰 때마다 대상 그룹에 넣어라"는 약속이다.

ECS → **Clusters** → `aid-replay` → 아래 **Services** 탭 → **Create**.

Environment:

- Compute options: **Launch type** → Launch type **FARGATE**, Platform version **LATEST**. (Capacity provider strategy가 기본으로 골라져 있으면 Launch type으로 바꾼다. 둘 다 결과는 같지만 화면을 단순하게.)

Deployment configuration:

| 칸 | 값 |
|---|---|
| Application type | **Service** |
| Task definition – Family / Revision | `aid-replay-server` / 가장 최근(1) |
| Service name | `aid-replay-service` |
| Service type | **Replica** |
| Desired tasks | `1` |

- **Health check grace period(상태 검사 유예 기간)**: `60` 초. 0.25 vCPU에서 서버가 뜨는 데 12 ~ 15초 걸리는데, 그 사이 검사에 떨어져도 죽이지 않게 한다. (2026-12-15 콘솔에서는 Load balancing이 아니라 이 Deployment configuration 안에 있었다.)

Deployment options, Deployment failure detection(circuit breaker, rollback 켜짐)은 기본값 그대로. 새 버전이 뜨지 못하면 이전 버전으로 돌아간다.

Networking:

- VPC: 기본 VPC.
- Subnets: 미리 다 골라져 있으면 **ap-northeast-2a와 2c의 서브넷만 남기고 X로 뺀다.** 로드 밸런서가 그 두 영역에만 있어서, 다른 영역에 서버가 뜨면 손님이 닿지 않는다.
- Security group: **Use an existing security group** → `default`를 빼고 `aid-replay-task`만.
- Public IP: **Turned on**. NAT 게이트웨이 없이 서버가 ECR에서 이미지를 받으려면 공인 IP가 있어야 한다(밖에서 9090으로 들어오는 것은 보안 그룹이 막는다).

Load balancing:

| 칸 | 값 |
|---|---|
| Use load balancing | 체크 |
| Load balancer type | **Application Load Balancer** |
| Container | `replay-server 9090:9090` |
| Application Load Balancer | **Use an existing load balancer** → `aid-replay-alb` |
| Listener | **Use an existing listener** → `443:HTTPS` |
| Target group | **Use an existing target group** → `aid-replay-tg` |

Service auto scaling, Volume, Tags: 건드리지 않는다 → **Create**.

**잘 떴는지 보기**: 서비스 → **Tasks** 탭에서 작업 하나가 Provisioning → Pending → **Running**. 그다음 EC2 → Target Groups → `aid-replay-tg` → **Targets** 탭에서 IP 하나가 **healthy**. 그러면 `https://<ALB DNS name>/api/scenes`가 200을 준다(인증서 이름 경고는 아직 정상).

**안 뜨면**: Tasks 탭의 멈춘 작업(Stopped) → **Stopped reason**과 **Logs** 탭. 흔한 원인: 이미지 주소 틀림(`CannotPullContainerError`), 공인 IP 꺼짐(이미지를 받으러 나가지 못함), `awslogs-create-group`이 남아 있음(로그 그룹 권한 오류), Architecture ARM64.

2026-12-15 확인(로드 밸런서 주소로, 인증서 이름 검사는 건너뜀): `GET /api/scenes` 200 (`scene-0916`, 0.08초), CORS 헤더 `Access-Control-Allow-Origin: https://aidviewer.ansmoon.dev`, `/replay` WebSocket 악수는 허용한 출처 101 / 다른 출처 403.

## 10. 주소 잇기 — Cloudflare `replay`, Vercel 환경 변수

**10-1. Cloudflare**

`ansmoon.dev` → **DNS → Records** → **Add record**.

| 칸 | 값 |
|---|---|
| Type | **CNAME** |
| Name | `replay` |
| Target | 로드 밸런서의 DNS name(`aid-replay-alb-….ap-northeast-2.elb.amazonaws.com`) |
| Proxy status | **DNS only (회색 구름)** |
| TTL | Auto |

DNS only인 이유: 주황 구름(Proxied)이면 Cloudflare가 중간에서 HTTPS를 한 번 더 풀고 묶는다. 인증서는 AWS(ACM)의 것을 쓰기로 했고(설계 결정), 트래픽을 Cloudflare에 거치게 할 까닭이 없다. A 레코드가 아니라 CNAME인 이유: 로드 밸런서의 IP는 AWS가 언제든 바꾼다. 이름을 가리켜야 따라간다.

확인: `https://replay.ansmoon.dev/api/scenes`가 경고 없이 열린다.

**10-2. Vercel**

**먼저 이 배포의 화면 쪽 변경(데이터 출처 표시 `nuScenes · CC BY-NC-SA 4.0 · modified`, 서버 없음·하루 상한 안내)이 main에 들어가 Production에 배포되어 있어야 한다.** 그 전에 이 값을 넣으면 공개 화면이 출처 표시 없이 nuScenes 데이터를 보여 준다(라이선스 조건 위반).

Vercel 대시보드 → 이 앱의 프로젝트 → **Settings → Environment Variables** → Add.

| 칸 | 값 |
|---|---|
| Key | `NEXT_PUBLIC_REPLAY_URL` |
| Value | `wss://replay.ansmoon.dev/replay` |
| Environments | **Production만** 체크 (Preview와 Development는 끈다) |

**Save** 뒤 **Deployments** → 맨 위(Production) 배포의 `⋯` → **Redeploy**. `NEXT_PUBLIC_`으로 시작하는 값은 빌드할 때 코드 안에 박히므로, 다시 빌드해야 화면에 반영된다.

## 11 ~ 이후 (만들면서 채운다)

보안 그룹 둘, 대상 그룹, 로드 밸런서 → 서비스 → Cloudflare `replay` CNAME → Vercel 환경 변수 → 전송량 경보.

## 모두 내리기

"만든 것" 표를 아래에서 위로 지운다. 켜 두기만 해도 돈이 드는 것(로드 밸런서, 공인 IP, Fargate 작업)을 먼저 지운다. 지운 뒤 Vercel의 `NEXT_PUBLIC_REPLAY_URL`을 지우고 다시 배포한다 → 화면은 "서버 없음" 안내로 돌아간다.
