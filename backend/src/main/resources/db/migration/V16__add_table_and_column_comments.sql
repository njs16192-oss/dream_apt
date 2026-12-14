-- 테이블·컬럼 설명. V1~V15는 체크섬 때문에 고치지 않고 여기서 단다
-- id, created_at, updated_at처럼 이름으로 뜻이 보이는 컬럼과 이미 설명이 있는 컬럼은 건너뛴다
 
-- 테이블
COMMENT ON TABLE apt_complex IS '아파트 단지. 국토부 실거래가 API의 aptSeq 하나가 한 행 (ADR 002)';
COMMENT ON TABLE apt_trade IS '매매 거래. 데이터를 지우는 경우는 없음';
COMMENT ON TABLE region IS '수집 지역, 시군구';
COMMENT ON TABLE collect_history IS '구x월 수집상태. 각 1 row';
COMMENT ON TABLE member IS '회원계정';
COMMENT ON TABLE watchlist IS '회원별 관심단지. 회원당 최대 50개';
 
-- apt_complex
COMMENT ON COLUMN apt_complex.apt_seq IS '단지 일련번호 (API의 aptSeq)';
COMMENT ON COLUMN apt_complex.name IS '단지명. 가장 늦은 계약일 거래 기준 (source_deal_date 참고)';
COMMENT ON COLUMN apt_complex.sgg_cd IS '시군구 코드 5자리 (region.sgg_cd)';
COMMENT ON COLUMN apt_complex.umd_cd IS '법정동 코드 뒤 5자리 (API의 umdCd)';
COMMENT ON COLUMN apt_complex.umd_nm IS '법정동 이름';
COMMENT ON COLUMN apt_complex.jibun IS '지번';
COMMENT ON COLUMN apt_complex.road_address IS '도로명 주소';
COMMENT ON COLUMN apt_complex.build_year IS '준공 연도';
 
-- apt_trade
COMMENT ON COLUMN apt_trade.deal_date IS '계약일';
COMMENT ON COLUMN apt_trade.floor IS '층';
COMMENT ON COLUMN apt_trade.apt_dong IS '동. 비어 있을 수 있음 (API의 aptDong)';
COMMENT ON COLUMN apt_trade.buyer_gbn IS '매수자 구분: 개인·법인 등 (API의 buyerGbn)';
COMMENT ON COLUMN apt_trade.seller_gbn IS '매도자 구분 (API의 slerGbn)';
COMMENT ON COLUMN apt_trade.dealing_gbn IS '거래 유형: 중개거래·직거래 (API의 dealingGbn)';
COMMENT ON COLUMN apt_trade.agent_sgg_nm IS '중개사무소 시군구 (API의 estateAgentSggNm)';
COMMENT ON COLUMN apt_trade.cancelled IS '계약 해제 여부. true면 유효 거래가 아님';
COMMENT ON COLUMN apt_trade.cancel_date IS '해제 사유 발생일 (API의 cdealDay)';
COMMENT ON COLUMN apt_trade.registered_date IS '등기 일자 (API의 rgstDate)';
 
-- region
COMMENT ON COLUMN region.sido_nm IS '시도 이름';
COMMENT ON COLUMN region.sgg_nm IS '시군구 이름';
COMMENT ON COLUMN region.collect_enabled IS '수집 여부. false면 배치가 이 구를 건너뛴다 (ADR 005)';
 
-- collect_history (결과 건수는 fetched와 같이 마지막 성공 기준)
COMMENT ON COLUMN collect_history.sgg_cd IS '시군구 코드 5자리 (region.sgg_cd)';
COMMENT ON COLUMN collect_history.last_attempted_at IS '마지막 시도 시각 (성공·실패 모두)';
COMMENT ON COLUMN collect_history.inserted IS '새로 저장한 거래 수';
COMMENT ON COLUMN collect_history.updated IS '값이 바뀐 거래 수';
COMMENT ON COLUMN collect_history.unchanged IS '그대로인 거래 수';
COMMENT ON COLUMN collect_history.missing IS '원본에서 사라져 missing_since를 표시한 거래 수';
COMMENT ON COLUMN collect_history.warnings IS '경고 메시지 목록';
 
-- new_high_event
COMMENT ON COLUMN new_high_event.trade_id IS '신고가가 된 거래 (apt_trade.id)';
 