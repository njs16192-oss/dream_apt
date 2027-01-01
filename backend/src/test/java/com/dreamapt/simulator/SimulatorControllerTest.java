package com.dreamapt.simulator;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.verify;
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
import org.junit.jupiter.params.provider.CsvSource;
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

    @Test
    void 예상가와_필요한_돈_응답_형식() throws Exception {
        given(service.getEstimate(FROM, TO, new MoveBudget(null, 150_000, 30_000, 5_000, 20_000)))
                .willReturn(new MoveEstimate(LocalDate.of(2026, 10, 25), YearMonth.of(2026, 9),
                        new EstimateHome("11710-8865", "헬리오시티", 85,
                                new PriceEstimate(100_000, 12, 1, true, false), 100_000),
                        new EstimateHome("11710-6266", "파크리오", 60, null, 150_000),
                        new MoveCost(4_500, 450, 0, 1_050, 500, 61_500, false, false, LocalDate.of(2027, 1, 1))));

        String body = mockMvc.perform(get("/api/simulator/estimate")
                .param("from", "11710-8865:85").param("to", "11710-6266:60").param("toPrice", "150000")
                .param("fromLoan", "30000").param("cash", "5000").param("loan", "20000"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        assertThat(body).isEqualTo("""
                {"baseDate":"2026-10-25","provisionalFrom":"2026-09",\
                "from":{"aptSeq":"11710-8865","name":"헬리오시티","areaGroup":85,\
                "estimate":{"amount":100000,"months":12,"count":1,"fewTrades":true,"provisional":false},"price":100000},\
                "to":{"aptSeq":"11710-6266","name":"파크리오","areaGroup":60,"estimate":null,"price":150000},\
                "cost":{"acquisitionTax":4500,"educationTax":450,"ruralTax":0,"buyBrokerage":1050,"sellBrokerage":500,\
                "requiredAmount":61500,"capitalGainsTaxNotice":false,"luxuryHomeNotice":false,\
                "ruleDate":"2027-01-01"}}""");
    }

    @Test
    void 금액을_생략하거나_비우면_가격은_예상가이고_나머지는_0이다() throws Exception {
        given(service.getEstimate(FROM, TO, new MoveBudget(null, null, 0, 0, 0)))
                .willReturn(new MoveEstimate(LocalDate.of(2026, 10, 25), YearMonth.of(2026, 9), null, null, null));

        mockMvc.perform(get("/api/simulator/estimate").param("from", "11710-8865:85").param("to", "11710-6266:60"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.baseDate").value("2026-10-25"));
        mockMvc.perform(get("/api/simulator/estimate").param("from", "11710-8865:85").param("to", "11710-6266:60")
                .param("fromPrice", "").param("toPrice", "").param("fromLoan", "").param("cash", "").param("loan", ""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.baseDate").value("2026-10-25"));
    }

    @ParameterizedTest
    @CsvSource({
            "fromPrice, 0", "toPrice, 0", "fromLoan, -1", "cash, -1", "loan, -1",
            "fromPrice, 10000001", "toPrice, 10000001", "fromLoan, 10000001", "cash, 10000001", "loan, 10000001",
            "cash, 1.5", "toPrice, 15억",
    })
    void 금액이_범위를_벗어나거나_정수가_아니면_ProblemDetail_400(String name, String value) throws Exception {
        mockMvc.perform(get("/api/simulator/estimate").param("from", "11710-8865:85").param("to", "11710-6266:60")
                .param(name, value))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON));

        verifyNoInteractions(service);
    }

    @Test
    void 금액은_양_끝을_포함한다() throws Exception {
        for (int amount : new int[] { 1, 10_000_000 }) {
            String value = String.valueOf(amount);
            mockMvc.perform(get("/api/simulator/estimate").param("from", "11710-8865:85").param("to", "11710-6266:60")
                    .param("fromPrice", value).param("toPrice", value).param("fromLoan", value).param("cash", value)
                    .param("loan", value))
                    .andExpect(status().isOk());

            verify(service).getEstimate(FROM, TO, new MoveBudget(amount, amount, amount, amount, amount));
        }
    }

    @Test
    void 예상가도_집_형식을_검사한다() throws Exception {
        mockMvc.perform(get("/api/simulator/estimate").param("from", "11710-8865").param("to", "11710-6266:60"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/simulator/estimate").param("from", "11710-8865:85").param("to", "11710-6266"))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(service);
    }
}
