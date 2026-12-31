package com.dreamapt.simulator;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import com.dreamapt.common.ApiExceptionHandler;
import com.dreamapt.common.BadRequestException;
import com.dreamapt.common.NotFoundException;
import com.dreamapt.security.SecurityConfig;

@WebMvcTest({ SimulatorController.class, ApiExceptionHandler.class })
@Import(SecurityConfig.class)
class SimulatorControllerTest {

    private static final HomeRef FROM = new HomeRef("11710-8865", 85);
    private static final HomeRef TO = new HomeRef("11710-6266", 60);

    @Autowired
    MockMvc mockMvc;

    @MockitoBean
    SimulatorService service;

    @Test
    void 가격_차이_응답_형식() throws Exception {
        given(service.getGap(FROM, TO)).willReturn(new PriceGap(LocalDate.of(2026, 10, 25), YearMonth.of(2026, 9),
                new GapHome("11710-8865", "헬리오시티", 85), new GapHome("11710-6266", "파크리오", 60),
                List.of(new GapQuarter(YearMonth.of(2026, 4), 245_000, 12, 310_000, 4, 65_000, false),
                        new GapQuarter(YearMonth.of(2026, 7), 250_000, 3, null, 0, null, true))));

        String body = mockMvc.perform(get("/api/simulator/gap").param("from", "11710-8865:85").param("to", "11710-6266:60"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        assertThat(body).isEqualTo("""
                {"baseDate":"2026-10-25","provisionalFrom":"2026-09",\
                "from":{"aptSeq":"11710-8865","name":"헬리오시티","areaGroup":85},\
                "to":{"aptSeq":"11710-6266","name":"파크리오","areaGroup":60},\
                "quarters":[{"startMonth":"2026-04","fromMedian":245000,"fromCount":12,"toMedian":310000,"toCount":4,\
                "gap":65000,"provisional":false},\
                {"startMonth":"2026-07","fromMedian":250000,"fromCount":3,"toMedian":null,"toCount":0,\
                "gap":null,"provisional":true}]}""");
    }

    @ParameterizedTest
    @ValueSource(strings = { "", "11710-8865", "11710-8865:", ":85", "11710:85", "11710-8865:85:1", "11710-8865:85.5",
            "11710-8865:-85", "11710-8865:99999999999", "11710-8865:85 " })
    void 집_형식이_틀리면_ProblemDetail_400(String wrong) throws Exception {
        String right = "11710-6266:85";

        mockMvc.perform(get("/api/simulator/gap").param("from", wrong).param("to", right))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON));
        mockMvc.perform(get("/api/simulator/gap").param("from", right).param("to", wrong))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON));

        verifyNoInteractions(service);
    }

    @Test
    void 집이_빠지면_400() throws Exception {
        mockMvc.perform(get("/api/simulator/gap").param("from", "11710-8865:85")).andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/simulator/gap").param("to", "11710-8865:85")).andExpect(status().isBadRequest());
    }

    @Test
    void 서비스의_거부는_400과_404로_나간다() throws Exception {
        given(service.getGap(FROM, FROM)).willThrow(new BadRequestException("지금 집과 목표 집이 같습니다"));
        given(service.getGap(FROM, TO)).willThrow(new NotFoundException("단지가 없습니다: 11710-6266"));

        mockMvc.perform(get("/api/simulator/gap").param("from", "11710-8865:85").param("to", "11710-8865:85"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("지금 집과 목표 집이 같습니다"));
        mockMvc.perform(get("/api/simulator/gap").param("from", "11710-8865:85").param("to", "11710-6266:60"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("단지가 없습니다: 11710-6266"));
    }
}
