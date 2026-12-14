# syntax=docker/dockerfile:1

# ---- Build stage: the official Maven image (pinned Maven and JDK 21) ----
# The image already contains Maven, so a clean build doesn't download a Maven distribution the way the wrapper does.
# The wrapper (mvnw) stays for local development. Dependency downloads retry on 429 and 5xx with backoff, because
# Maven Central rate-limits shared CI runners.
FROM maven:3.10.2-eclipse-temurin-21-alpine AS build
WORKDIR /workspace
ENV MAVEN_ARGS="-B -q -Daether.connector.http.retryHandler.count=6 -Daether.connector.http.retryHandler.interval=3000 -Daether.connector.http.retryHandler.serviceUnavailable=429,500,502,503,504"
# Optional mirror of Maven Central (CI sets one, because Central still rate-limits shared runners after retries).
ARG MAVEN_MIRROR=
RUN if [ -n "$MAVEN_MIRROR" ]; then \
      printf '<settings><mirrors><mirror><id>mirror</id><mirrorOf>central</mirrorOf><url>%s</url></mirror></mirrors></settings>' \
        "$MAVEN_MIRROR" > /usr/share/maven/conf/settings.xml; \
    fi
COPY pom.xml ./
RUN --mount=type=cache,target=/root/.m2 mvn dependency:go-offline
COPY src src
# Tests run separately (they need Docker for Testcontainers); the image build only packages the app.
RUN --mount=type=cache,target=/root/.m2 mvn package -DskipTests \
    && cp target/chess-arena-backend-*.jar app.jar

# ---- Runtime stage: JRE only, non-root ----
FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app
COPY --from=build /workspace/app.jar app.jar
USER app
EXPOSE 8080
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
HEALTHCHECK --interval=10s --timeout=3s --start-period=40s --retries=6 \
  CMD wget -qO- http://127.0.0.1:8080/actuator/health/readiness | grep -q '"UP"' || exit 1
ENTRYPOINT ["java", "-jar", "app.jar"]
