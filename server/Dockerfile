FROM maven:3.9.11-eclipse-temurin-21 AS build
WORKDIR /src
COPY pom.xml .
COPY engine engine
COPY server server
RUN mvn -B -pl server -am package -DskipTests
FROM eclipse-temurin:25-jre
WORKDIR /app
COPY --from=build /src/server/target/server-1.0.0.jar app.jar
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
RUN useradd -r -s /usr/sbin/nologin flow && mkdir -p /app/data && chown -R flow:flow /app
USER flow
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s CMD ["curl","-f","http://localhost:8080/actuator/health"]
ENTRYPOINT ["java","-jar","app.jar"]
