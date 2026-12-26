package com.dreamapt.support;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * 통합 테스트용 PostgreSQL(PostGIS) 컨테이너. 로컬 docker-compose·k8s와 같은 이미지를 쓴다.
 * {@code @ServiceConnection}이 컨테이너 접속 정보를 datasource 설정으로 연결해 준다.
 */
@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfiguration {

    /**
     * imresamu/postgis:17-3.5와 같은 digest (ADR 012 5절 DB 이미지).
     * Testcontainers는 "이름:태그@digest" 형식을 받지 않아 태그를 뺐다
     */
    private static final DockerImageName POSTGIS = DockerImageName
            .parse("imresamu/postgis@sha256:35fe7dceda62bfe7d2965b0ba78d915ff9f901b5e0466d633ecc58421b5b5210")
            .asCompatibleSubstituteFor("postgres");

    @Bean
    @ServiceConnection
    PostgreSQLContainer postgresContainer() {
        return new PostgreSQLContainer(POSTGIS);
    }
}
