-- 일별 집계. k: v(조회), u(방문자), co(국가), re(지역), ci(도시), pg(페이지), rf(유입), lg(사이트 언어), dv(기기)
CREATE TABLE IF NOT EXISTS c (day TEXT NOT NULL, k TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, k, key));
-- 페이지 제목 (가장 최근 것)
CREATE TABLE IF NOT EXISTS t (path TEXT PRIMARY KEY, title TEXT);
-- 방문자 중복 확인용: 하루짜리 해시(그날의 무작위 값 + IP + 브라우저). 이튿날 지운다. IP 자체는 저장하지 않는다.
CREATE TABLE IF NOT EXISTS seen (day TEXT NOT NULL, h TEXT NOT NULL, PRIMARY KEY (day, h));
CREATE TABLE IF NOT EXISTS salt (day TEXT PRIMARY KEY, s TEXT NOT NULL);
