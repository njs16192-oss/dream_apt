package com.dreamapt.common;

/** 횟수 제한에 걸렸을 때. ApiExceptionHandler가 429 + Retry-After(초) 헤더로 응답한다 */
public class TooManyRequestsException extends RuntimeException {

    private final long retryAfterSeconds;

    public TooManyRequestsException(long retryAfterSeconds) {
        super("요청이 너무 많습니다. " + retryAfterSeconds + "초 뒤에 다시 시도해 주세요");
        this.retryAfterSeconds = retryAfterSeconds;
    }

    public long getRetryAfterSeconds() {
        return retryAfterSeconds;
    }
}
