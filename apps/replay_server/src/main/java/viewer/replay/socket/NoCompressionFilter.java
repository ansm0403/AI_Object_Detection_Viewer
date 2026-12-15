package viewer.replay.socket;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * WebSocket 압축(permessage-deflate)을 끈다. 브라우저가 압축을 제안하는 요청 헤더를 숨기는
 * 방식으로.
 *
 * <p>모든 브라우저가 {@code Sec-WebSocket-Extensions: permessage-deflate}를 보내고, 서블릿
 * 컨테이너는 따로 말하지 않으면 그것을 받아들인다. 이 스트림에는 손해인 거래다:
 *
 * <ul>
 *   <li>sweep 하나는 이미 16비트 정수로 줄인 점 약 200KB다: 압축해도 약 67%로만 줄어든다.
 *       사진은 JPEG라 100%(줄지 않는다).
 *   <li>컨테이너는 메시지를 8KB 조각으로 압축하고 조각마다 따로 쓴다. 그래서 sweep 하나가 쓰기
 *       1번이 아니라 약 17번이 됐다. 개발 컴퓨터에서 잰 결과: 보내는 스레드가 두 sweep 사이의
 *       50ms 대부분을 sweep 하나에 쓰고, 컴퓨터가 조금만 느려지면(터보 없음, 다른 프로그램이
 *       바쁨) 뒤처져 보내는 큐가 버리기 시작했다 — 브라우저는 초당 20개가 아니라 0 ~ 5개를 받았다.
 *   <li>브라우저도 Worker가 보기 전에 메시지마다 다시 압축을 풀어야 한다.
 * </ul>
 *
 * <p>헤더는 앱 전체에서 숨긴다(WebSocket 주소는 {@code /replay} 하나뿐이다). 제안이 없으면
 * 아무것도 협상되지 않으므로, 응답에 {@code Sec-WebSocket-Extensions}가 없고 메시지는 그대로
 * 나간다.
 * (대가: 전송량이 압축했을 때보다 많다 — 공개 서버는 하루 전송량 상한으로 막는다.)
 *
 * <p>NestJS로 치면: 게이트웨이가 업그레이드 요청을 보기 전에 요청 헤더 하나를 지우는 Express
 * 미들웨어다({@code ws} 어댑터라면 {@code perMessageDeflate: false}).
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class NoCompressionFilter extends OncePerRequestFilter {

  static final String OFFER_HEADER = "Sec-WebSocket-Extensions";

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    return request.getHeader(OFFER_HEADER) == null; // 압축을 제안하지 않은 요청은 건드리지 않는다
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    chain.doFilter(new WithoutOffer(request), response); // 헤더 하나를 뺀 요청으로 바꿔 넘긴다
  }

  /** 헤더 하나만 뺀 같은 요청. 헤더 이름은 대소문자를 가리지 않는다. */
  private static final class WithoutOffer extends HttpServletRequestWrapper {

    WithoutOffer(HttpServletRequest request) {
      super(request);
    }

    @Override
    public String getHeader(String name) {
      return OFFER_HEADER.equalsIgnoreCase(name) ? null : super.getHeader(name);
    }

    @Override
    public Enumeration<String> getHeaders(String name) {
      return OFFER_HEADER.equalsIgnoreCase(name) ? Collections.emptyEnumeration() : super.getHeaders(name);
    }

    @Override
    public Enumeration<String> getHeaderNames() {
      List<String> names = Collections.list(super.getHeaderNames());
      names.removeIf(OFFER_HEADER::equalsIgnoreCase);
      return Collections.enumeration(names);
    }
  }
}
