package com.dreamapt.support;

import java.time.Duration;
import java.util.concurrent.atomic.AtomicLong;

import io.github.bucket4j.TimeMeter;

/** 테스트에서 직접 움직이는 Bucket4j 시계. 기다리지 않고 "시간이 지난 뒤"를 만든다 */
public class ManualTimeMeter implements TimeMeter {

    private final AtomicLong nanos = new AtomicLong();

    public void advance(Duration duration) {
        nanos.addAndGet(duration.toNanos());
    }

    @Override
    public long currentTimeNanos() {
        return nanos.get();
    }

    @Override
    public boolean isWallClockBased() {
        return false;
    }
}
