package com.dreamapt.common;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

import com.dreamapt.support.TestcontainersConfiguration;

/**
 * k8s probe 그룹에 무엇이 들어가는지 (ADR 012 5절 probe). DB가 죽었다고 치고 본다.
 * <ul>
 * <li>liveness는 DB를 보지 않는다 → 200. DB가 잠깐 죽어도 k8s가 백엔드를 재시작하지 않는다</li>
 * <li>readiness는 DB를 본다 → 503. k8s가 트래픽만 뺀다</li>
 * </ul>
 * 운영은 구성 요소를 숨기므로(show-details never) 이 테스트에서만 구성 요소 이름을 보이게 한다.
 */
@SpringBootTest(properties = "management.endpoint.health.show-components=always")
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, HealthProbeIntegrationTest.DbDown.class })
class HealthProbeIntegrationTest {

    @Autowired
    MockMvc mockMvc;

    /** 같은 이름의 빈이 있으면 Boot의 DB health 자동 설정이 물러난다. 구성 요소 이름은 접미사를 뗀 "db"다 */
    @TestConfiguration(proxyBeanMethods = false)
    static class DbDown {
        @Bean
        HealthIndicator dbHealthContributor() {
            return () -> Health.down().build();
        }
    }

    @Test
    void liveness에는_DB가_들어가지_않는다() throws Exception {
        // DB가 DOWN인데 UP이면 DB가 그룹에 없는 것이다.
        // Boot가 자동으로 만드는 liveness 그룹은 show-components를 따르지 않아 구성 요소 이름은 보이지 않는다.
        // 그렇다고 group.liveness.* 속성을 하나라도 주면 사용자 정의 그룹이 되어 include 기본값이 *(DB 포함)로 바뀐다
        mockMvc.perform(get("/actuator/health/liveness"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.components.db").doesNotExist());
    }

    @Test
    void readiness에는_DB가_들어간다() throws Exception {
        mockMvc.perform(get("/actuator/health/readiness"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.status").value("DOWN"))
                .andExpect(jsonPath("$.components.readinessState.status").value("UP"))
                .andExpect(jsonPath("$.components.db.status").value("DOWN"));
    }

    @Test
    void 전체_health도_DB를_본다() throws Exception {
        // CI(api-schema)가 기다리는 /actuator/health는 그대로 DB를 포함한다
        mockMvc.perform(get("/actuator/health"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.components.db.status").value("DOWN"));
    }
}
