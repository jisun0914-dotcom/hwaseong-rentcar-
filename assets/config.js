/* Supabase 연결 설정 (공개용 publishable 키만 — 비밀 키는 절대 넣지 않습니다)
   · SUPABASE_URL/KEY  : 화성렌트카 업무 데이터 (직원·할일·차량·보험보증)
   · AI_URL/AI_KEY     : 계약서 AI 인식 함수 + 롯데·SK 빠른 계약 저장 테이블
                         (지선님 계정의 Supabase 프로젝트 — 공개 키라 화면에 보여도 되는 값입니다) */
window.HR_CONFIG = {
  SUPABASE_URL: 'https://aitzwkshtgmvoyympoep.supabase.co',
  SUPABASE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFpdHp3a3NodGdtdm95eW1wb2VwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzMTg3NTMsImV4cCI6MjExMTg5NDc1M30.lUpTlVVy21JmKojkrVjpSafNmt5XeXZSusNDkYLBiPw',
  AI_URL: 'https://ppiidimdbncxfkdbivzc.supabase.co',
  AI_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBwaWlkaW1kYm5jeGZrZGJpdnpjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0NDUzNDAsImV4cCI6MjExMjAyMTM0MH0.mJLIJMcR8lkZKW2C5iCIM4cQjBUV7ggenxr8vfFfBAo',
  PREFIX: 'rentcar_',
  REFRESH_MS: 20000
};
