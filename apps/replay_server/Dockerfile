# syntax=docker/dockerfile:1
#
# The replay server as one image: Java 25 runtime + the server jar + the recording bundle(s).
# The server stores nothing, so the image is everything it needs — no volume, no database.
#
# Build from the REPOSITORY ROOT (the message contract, proto/, lives there), and say where the
# recording bundles are. They are outside the repository (about 93 MB a scene, made by
# scripts/prep_replay.py), so they come in as a second, named build context:
#
#   docker build -f apps/replay_server/Dockerfile \
#     --build-context bundles=C:/data/sets/nuscenes_replay \
#     -t replay-server .
#
# Run it the way it runs on a server (docs/deploy/replay_server_fargate.md has the real values):
#
#   docker run --rm -p 9090:9090 -e "REPLAY_ALLOWED_ORIGINS=http://localhost:*" replay-server
#
# What is sent to the builder from the repository is narrowed by Dockerfile.dockerignore next to
# this file (only proto/ and this folder's sources).

# ---- 1. build the jar --------------------------------------------------------------------------
# With the JDK and Gradle. None of this ends up in the final image.
FROM eclipse-temurin:25-jdk-noble AS build
WORKDIR /src
COPY proto proto
COPY apps/replay_server apps/replay_server
WORKDIR /src/apps/replay_server
# The cache mount keeps Gradle itself and the downloaded libraries between builds (it is not part
# of any image layer). Tests are not run here: CI runs them (`./gradlew test`) on every push.
RUN --mount=type=cache,target=/root/.gradle \
    sh ./gradlew --no-daemon bootJar

# ---- 2. the image that runs ----------------------------------------------------------------------
# JRE only (no compiler).
FROM eclipse-temurin:25-jre-noble

# Not root: the server only reads its jar and the bundles and listens on a high port.
RUN useradd --system --no-create-home --shell /usr/sbin/nologin replay

# The recordings first: they are the big layer (about 93 MB a scene) and change rarely, so a new
# build of the code re-uploads only the small jar layer after it.
# One line per scene that this server offers. The scenes are nuScenes data (CC BY-NC-SA 4.0).
COPY --from=bundles scene-0916 /data/scene-0916

COPY --from=build /src/apps/replay_server/build/libs/replay-server-*.jar /app/replay-server.jar

# REPLAY_DATA_DIR: where the COPY above put the bundles.
# TZ: the day of the daily sending limit (REPLAY_DAILY_LIMIT) turns at midnight in this zone, and
#     log times are written in it.
# The rest is set where the container is started: REPLAY_ALLOWED_ORIGINS, REPLAY_MAX_CONNECTIONS,
# REPLAY_DAILY_LIMIT (see README.md).
ENV REPLAY_DATA_DIR=/data \
    TZ=Asia/Seoul

EXPOSE 9090
USER replay
# Exec form: java is process 1 and gets the stop signal itself, so connections are closed properly
# when the container is replaced.
ENTRYPOINT ["java", "-jar", "/app/replay-server.jar"]
