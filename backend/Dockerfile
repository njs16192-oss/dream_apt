# 백엔드 이미지 (ADR 012 ⑥). 웹 앱과 수집 배치가 같은 이미지를 쓴다
#   웹:   docker run <이미지>
#   배치: docker run <이미지> --spring.profiles.active=batch --mode=daily

# 1단계: 빌드 (JDK)
FROM eclipse-temurin:17-jdk-noble AS build
WORKDIR /workspace

# 잘 안 바뀌는 것부터 복사한다. build.gradle이 그대로면 소스를 고쳐도 아래 의존성 레이어를 다시 쓴다
COPY gradlew settings.gradle build.gradle ./
COPY gradle gradle
RUN ./gradlew --no-daemon downloadDependencies

COPY src src
# 테스트는 CI가 이미 돌린다
RUN ./gradlew --no-daemon bootJar -x test

# 2단계: 실행 (JRE)
FROM eclipse-temurin:17-jre-noble
WORKDIR /app
COPY --from=build /workspace/build/libs/app.jar app.jar

# 힙 상한을 컨테이너 메모리 한도의 75%로 (ADR 012 ⑨)
ENV JAVA_TOOL_OPTIONS=-XX:MaxRAMPercentage=75

# 이름 대신 숫자여야 k8s의 runAsNonRoot가 root가 아님을 확인할 수 있다
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
