-- 내 집과 목표 면적 저장 (ADR 013 ⑤). 현금·대출·직접 입력한 가격은 저장하지 않는다. 금액 컬럼을 만들지 않는다.

-- 1. member_home: 회원당 1개. 컬럼 목록은 MemberHomeSchemaIntegrationTest가 고정한다
CREATE TABLE member_home (
    member_id   BIGINT  NOT NULL REFERENCES member(id) ON DELETE CASCADE,
    apt_seq     VARCHAR(20) NOT NULL REFERENCES apt_complex(apt_seq),
    area_group  INT NOT NULL,
    updated_at  TIMESTAMPTZ  NOT NULL,
    CONSTRAINT pk_member_home PRIMARY KEY (member_id)
);

-- 2. watchlist에 목표 면적 추가. NOT NULL이 없으니 기존 행은 비어 있다
ALTER TABLE watchlist ADD COLUMN area_group INT;

-- 3. COMMENT
COMMENT ON TABLE member_home IS '회원의 지금 집 (회원당 1개). 금액은 저장하지 않는다. ADR 013 ⑤';
COMMENT ON COLUMN member_home.member_id IS '회원 ID. 기본 키라 회원당 한 행, 탈퇴하면 함께 삭제';
COMMENT ON COLUMN member_home.apt_seq IS '지금 집의 단지 ID';
COMMENT ON COLUMN member_home.area_group IS '지금 집의 면적 그룹: 전용면적(㎡) 정수 반올림';
COMMENT ON COLUMN member_home.updated_at IS '마지막으로 저장한 시각';
COMMENT ON COLUMN watchlist.area_group IS '목표 면적 그룹. 고르지 않았으면 null';
