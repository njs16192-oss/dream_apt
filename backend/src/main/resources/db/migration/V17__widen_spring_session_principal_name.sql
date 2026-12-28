-- principal_name에는 로그인한 회원의 이메일이 그대로 들어간다 (LoginMember.getUsername).
-- Spring Session 기본 스키마(V12)는 100자라, 100자가 넘는 이메일은 가입은 되고 로그인할 때 세션 저장이 실패했다.
-- member.email(V11)과 같은 길이로 맞춘다. varchar 길이를 늘리기만 하므로 테이블을 다시 쓰지 않는다
ALTER TABLE spring_session ALTER COLUMN principal_name TYPE VARCHAR(254);
