package com.dreamapt.member;

import com.dreamapt.common.BadRequestException;

/**
 * 로그인한 회원이 확인용 비밀번호를 틀렸을 때. 400으로 응답한다.
 * 401이 아닌 이유: 화면은 회원 API의 401을 세션 만료로 보고 로그아웃 처리한다 (ADR 011 5절).
 */
public class WrongPasswordException extends BadRequestException {

    static final String MESSAGE = "비밀번호가 맞지 않습니다";

    public WrongPasswordException() {
        super(MESSAGE);
    }
}
