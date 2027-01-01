package com.dreamapt.common;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.util.List;

import org.junit.jupiter.api.Nested;
import org.springdoc.core.models.GroupedOpenApi;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.core.env.Environment;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import com.dreamapt.support.TestcontainersConfiguration;

/** API 문서 그룹: public은 항상, admin은 설정이 켜졌을 때만. 아무 설정이 없으면 안전한 쪽(admin 없음)이다. */
class ApiDocsIntegrationTest {

    /**
     * jar 실행(k8s)과 같은 조건: 활성 프로필 없음, spring.profiles.default 없음(bootRun에서만 local),
     * API_DOCS_ADMIN_ENABLED 없음. 테스트 JVM에는 bootRun의 systemProperty가 들어오지 않는다.
     */
    @Nested
    @SpringBootTest
    @AutoConfigureMockMvc
    @Import(TestcontainersConfiguration.class)
    class 프로필과_설정이_없으면 {

        @Autowired
        MockMvc mockMvc;

        @Autowired
        Environment environment;

        @Autowired
        List<GroupedOpenApi> groups;

        @Test
        void jar_실행과_같은_조건이다() {
            assertThat(System.getProperty("spring.profiles.default")).isNull();
            assertThat(System.getenv("API_DOCS_ADMIN_ENABLED")).isNull();
            assertThat(environment.getActiveProfiles()).isEmpty();
            assertThat(environment.getDefaultProfiles()).containsExactly("default");
        }

        /**
         * forward-headers-strategy: framework (ADR 012 ⑨). Traefik 뒤에서 앱이 X-Forwarded-*를 읽는지 본다.
         * 같은 필터(ForwardedHeaderFilter)가 X-Forwarded-For로 request.getRemoteAddr()(횟수 제한의 IP 기준)도 바꾼다
         */
        @Test
        void 프록시가_붙인_X_Forwarded_헤더로_문서의_서버_주소를_만든다() throws Exception {
            mockMvc.perform(get("/v3/api-docs/public")
                    .header("X-Forwarded-Proto", "https")
                    .header("X-Forwarded-Host", "dreamapt.example.com")
                    .header("X-Forwarded-For", "203.0.113.7"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.servers[0].url").value("https://dreamapt.example.com"));
        }

        @Test
        void 관리_API_문서는_꺼져_있고_public_그룹만_있다() {
            assertThat(environment.getProperty("dreamapt.docs.admin-enabled", Boolean.class)).isFalse();
            assertThat(groups).extracting(GroupedOpenApi::getGroup).containsExactly("public");
        }

        @Test
        void public_그룹에는_조회_API만_있고_관리_API는_없다() throws Exception {
            String doc = body("/v3/api-docs/public");

            assertThat(doc).contains("\"/api/ping\"").doesNotContain("/api/admin");
        }

        @Test
        void admin_그룹은_만들지_않는다() throws Exception {
            mockMvc.perform(get("/v3/api-docs/admin")).andExpect(status().isNotFound());
            mockMvc.perform(get("/v3/api-docs/swagger-config"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.urls[*].name").value(org.hamcrest.Matchers.contains("공개 API")));
        }

        @Test
        void 그룹_없는_기본_문서에도_관리_API_경로와_응답_스키마가_없다() throws Exception {
            for (String path : new String[] { "/v3/api-docs", "/v3/api-docs/public" }) {
                assertThat(body(path)).contains("\"/api/ping\"")
                        .doesNotContain("/api/admin", "CollectResult", "CollectJobResponse");
            }
        }

        @Test
        void null일_수_있는_객체는_객체와_null의_oneOf다() throws Exception {
            String properties = "$.components.schemas.MoveEstimate.properties";
            mockMvc.perform(get("/v3/api-docs/public"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath(properties + ".cost.oneOf[0].$ref").value("#/components/schemas/MoveCost"))
                    .andExpect(jsonPath(properties + ".cost.oneOf[1].type").value("null"))
                    .andExpect(jsonPath(properties + ".cost.description").value(containsString("null")))
                    // null이 될 수 없는 객체는 그대로 둔다
                    .andExpect(jsonPath(properties + ".from.$ref").value("#/components/schemas/EstimateHome"))
                    // oneOf 안에서만 쓰는 스키마도 문서에 남는다
                    .andExpect(jsonPath("$.components.schemas.MoveCost").exists());
        }

        @Test
        void 조회_API_문서에_태그와_단위_일괄_거래_provisional_설명이_있다() throws Exception {
            String complexes = "$.paths['/api/complexes']";
            String schemas = "$.components.schemas";
            mockMvc.perform(get("/v3/api-docs/public"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath(complexes + ".get.tags[0]").value("단지"))
                    .andExpect(jsonPath(complexes + ".get.summary").value("단지 검색"))
                    .andExpect(jsonPath("$.paths['/api/complexes/{aptSeq}/areas/{areaGroup}/monthly'].get.summary")
                            .value("면적 그룹 월별 가격"))
                    .andExpect(jsonPath("$.paths['/api/regions/{sggCd}/monthly'].get.tags[0]").value("지역"))
                    .andExpect(jsonPath(schemas + ".MonthlyPrice.properties.month.type").value("string"))
                    .andExpect(jsonPath(schemas + ".MonthlyPrice.properties.medianAmount.description")
                            .value(containsString("만원")))
                    .andExpect(jsonPath(schemas + ".MonthlyPrice.properties.count.description")
                            .value(containsString("일괄 거래 제외")))
                    .andExpect(jsonPath(schemas + ".MonthlyPrice.properties.provisional.description")
                            .value(containsString("집계 중")))
                    .andExpect(jsonPath(schemas + ".TradeItem.properties.bulk.description")
                            .value(containsString("10건 이상")))
                    .andExpect(jsonPath(schemas + ".AreaGroupSummary.properties.lastDealAmount.description")
                            .value(containsString("일괄 거래 제외")));
        }

        @Test
        void Swagger_UI가_열린다() throws Exception {
            mockMvc.perform(get("/swagger-ui/index.html")).andExpect(status().isOk());
        }

        @Test
        void Swagger_UI는_XSRF_TOKEN_쿠키를_헤더로_보낸다() throws Exception {
            // springdoc이 csrf.enabled일 때 initializer에 쿠키를 읽어 헤더를 붙이는 requestInterceptor를 넣는다
            assertThat(body("/swagger-ui/swagger-initializer.js")).contains("XSRF-TOKEN", "X-XSRF-TOKEN");
        }

        private String body(String path) throws Exception {
            return mockMvc.perform(get(path)).andExpect(status().isOk()).andReturn().getResponse()
                    .getContentAsString(StandardCharsets.UTF_8);
        }
    }

    @Nested
    @SpringBootTest(properties = "dreamapt.docs.admin-enabled=true")
    @AutoConfigureMockMvc
    @Import(TestcontainersConfiguration.class)
    class 관리_API_문서를_켜면 {

        @Autowired
        MockMvc mockMvc;

        @Test
        void admin_그룹에_관리_API가_있다() throws Exception {
            mockMvc.perform(get("/v3/api-docs/admin"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.paths['/api/admin/collect']").exists())
                    .andExpect(jsonPath("$.paths['/api/admin/collect/jobs']").exists())
                    .andExpect(jsonPath("$.paths['/api/ping']").doesNotExist());
        }
    }

    @Nested
    @SpringBootTest
    @ActiveProfiles("local")
    @AutoConfigureMockMvc
    @Import(TestcontainersConfiguration.class)
    class local_프로필이면 {

        @Autowired
        MockMvc mockMvc;

        @Test
        void admin_그룹이_있다() throws Exception {
            mockMvc.perform(get("/v3/api-docs/admin"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.paths['/api/admin/collect']").exists());
        }
    }

    @Nested
    @SpringBootTest(properties = "springdoc.swagger-ui.enabled=false")
    @AutoConfigureMockMvc
    @Import(TestcontainersConfiguration.class)
    class Swagger_UI를_끄면 {

        @Autowired
        MockMvc mockMvc;

        @Test
        void Swagger_UI가_없다() throws Exception {
            mockMvc.perform(get("/swagger-ui/index.html")).andExpect(status().isNotFound());
        }
    }
}
