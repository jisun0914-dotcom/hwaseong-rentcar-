/**
 * 화성렌트카 — 종이 계약서 사진 AI 인식 (보험청구서 자동 채움)
 * ============================================================================
 * Edge Function 이름: ocr-rentcar-contract
 *
 * 앱의 [화성] 탭 → "계약서 사진으로 청구서 채우기"에서 사진을 찍거나 앨범에서
 * 올리면, 이 함수가 Gemini(gemini-3.5-flash-lite)에게 계약서 사진을 읽게 해
 * 보험청구서(cl_*)에 그대로 넣을 수 있는 값으로 돌려줍니다.
 *
 * 요청 (POST, 로그인 없음 — 화성렌트카 앱은 초대 코드 방식이고 로그인이 없습니다)
 *   { images: [{ base64: string, mimeType: string }],  // 1~3장
 *     branch?: "화성" }
 *
 * 응답
 *   { ok: true,
 *     fields: { renter_name, renter_rrn, renter_phone, renter_addr, renter_lic,
 *               car_model, car_no,
 *               out_date, out_time, in_date, in_time, total_period,
 *               acc_no, acc_date, acc_time, ins_company, ins_staff, ins_staff_tel,
 *               damage_model, damage_no,
 *               garage, garage_staff, garage_tel,
 *               daily_rate, memo },              // 못 읽은 값은 "" (절대 지어내지 않음)
 *     found: string[],   // 읽은 항목 키
 *     missing: string[], // 못 읽은 항목 키
 *     confidence: number, // 0~1
 *     note: string }      // 사진 품질·추가 촬영 안내 한 줄
 *   실패 — { ok: false, error: string }, 4xx/5xx
 *
 * 준비물 (배포할 때 한 번만)
 *   supabase secrets set GEMINI_API_KEY=...   ← 워티크와 같은 프로젝트라 이미 설정돼 있음
 *   supabase functions deploy ocr-rentcar-contract --no-verify-jwt
 *
 * 원칙: 사진에서 확인되지 않은 값은 빈 문자열로 돌려줍니다. (청구서에 잘못된 숫자가
 *       들어가면 보험 청구가 틀어지므로, 모르면 비워 두고 사람이 채우게 합니다.)
 * ============================================================================
 */

const MODEL = "gemini-3.5-flash-lite";
const MAX_IMAGES = 3;
const MAX_IMAGE_BASE64 = 6_000_000; // 한 장 약 4.5MB
const MODEL_TIMEOUT_MS = 45_000;
const RATE_LIMIT = 30; // IP당 10분에 30회 (실수로 반복 호출하는 것을 막는 정도)
const RATE_WINDOW_MS = 10 * 60 * 1000;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const FIELD_LABELS: Record<string, string> = {
  renter_name: "임차인 성명",
  renter_rrn: "주민번호",
  renter_phone: "임차인 연락처",
  renter_addr: "임차인 주소",
  renter_lic: "운전면허번호",
  car_model: "차종",
  car_no: "차량번호",
  out_date: "출발 날짜",
  out_time: "출발 시간",
  in_date: "반납 날짜",
  in_time: "반납 시간",
  total_period: "총 사용기간",
  acc_no: "사고접수번호",
  acc_date: "사고일시(날짜)",
  acc_time: "사고일시(시간)",
  ins_company: "보험사",
  ins_staff: "보험 담당자",
  ins_staff_tel: "담당자 연락처",
  damage_model: "피해차종",
  damage_no: "피해차량번호",
  garage: "정비공장",
  garage_staff: "정비 담당자",
  garage_tel: "정비공장 연락처",
  daily_rate: "적용요금(1일)",
  memo: "메모",
};

const SYSTEM_PROMPT = [
  "너는 한국 렌터카 회사 '주식회사 화성렌트카'의 계약서 사진 입력 도우미다.",
  "사용자가 종이 '차량 (단기·장기) 임대 계약서' 사진 1~3장을 준다. 앞면/뒷면/요금표일 수 있다.",
  "사진에 실제로 인쇄·기록된 내용만 읽어서 정해진 JSON으로 돌려준다.",
  "",
  "규칙:",
  "- 보이지 않는 값은 절대 만들어내지 않는다. 빈 문자열(\"\")로 둔다.",
  "- 글씨가 흐리거나 잘려서 확신이 없으면 빈 문자열로 둔다. 추측해서 채우지 않는다.",
  "- 이름·차량번호·접수번호·날짜는 특히 정확히 본 것만 적는다.",
  "- 날짜는 YYYY-MM-DD 로 적는다. 두 자리 연도(26.12.10)는 20xx 로 읽는다.",
  "- 시간은 24시간제 HH:MM 으로 적는다. '오후 5:50'은 '17:50'.",
  "- 차량번호는 사진에 적힌 그대로, 띄어쓰기 없이 적는다. (예: 146하4160)",
  "- 금액은 숫자만 적는다. (예: 209700)",
  "- 사고접수번호(acc_no)에는 번호만 적는다. 옆에 적힌 보험사 이름(예: 현대, DB, 삼성화재)은 ins_company 로 옮기고 접수번호에 섞지 않는다.",
  "- 사고일시(acc_date·acc_time)는 계약서에 그 칸이 실제로 적혀 있을 때만 적는다. 사고접수번호나 계약일에서 날짜를 추측하지 않는다.",
  "- 날짜·숫자를 다른 칸의 값으로 추측해 채우지 않는다. 계약일과 출발일시가 다르면 적힌 그대로 적는다.",
  "- 계약서에 없는 항목(예: 적용요금표가 사진에 없을 때 daily_rate)은 빈 문자열.",
  "- note 에는 사진 품질이나 다시 찍어야 할 부분을 한국어 한 줄로 적는다. 없으면 빈 문자열.",
].join("\n");

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: "OBJECT",
  properties: {
    renter_name: { type: "STRING" },
    renter_rrn: { type: "STRING" },
    renter_phone: { type: "STRING" },
    renter_addr: { type: "STRING" },
    renter_lic: { type: "STRING" },
    car_model: { type: "STRING" },
    car_no: { type: "STRING" },
    out_date: { type: "STRING" },
    out_time: { type: "STRING" },
    in_date: { type: "STRING" },
    in_time: { type: "STRING" },
    total_period: { type: "STRING" },
    acc_no: { type: "STRING" },
    acc_date: { type: "STRING" },
    acc_time: { type: "STRING" },
    ins_company: { type: "STRING" },
    ins_staff: { type: "STRING" },
    ins_staff_tel: { type: "STRING" },
    damage_model: { type: "STRING" },
    damage_no: { type: "STRING" },
    garage: { type: "STRING" },
    garage_staff: { type: "STRING" },
    garage_tel: { type: "STRING" },
    daily_rate: { type: "STRING" },
    memo: { type: "STRING" },
    confidence: { type: "NUMBER" },
    note: { type: "STRING" },
  },
  required: ["renter_name", "car_no", "confidence"],
};

type ImageInput = { base64: string; mimeType: string };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

function clip(value: unknown, max: number): string {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

/** 날짜 표기 여러 가지를 YYYY-MM-DD 로 맞춥니다. 확실하지 않으면 "". */
function normDate(value: unknown): string {
  const s = String(value ?? "").trim();
  if (!s) return "";
  let m = s.match(/(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
  if (!m) {
    const m2 = s.match(/^(\d{2})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})$/);
    if (m2) m = ["", "20" + m2[1], m2[2], m2[3]] as unknown as RegExpMatchArray;
    else {
      const m3 = s.match(/(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
      if (!m3) return "";
      const year = String(new Date(Date.now() + 9 * 3600_000).getUTCFullYear());
      m = ["", year, m3[1], m3[2]] as unknown as RegExpMatchArray;
    }
  }
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return "";
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** 시간 표기를 24시간제 HH:MM 으로 맞춥니다. */
function normTime(value: unknown): string {
  const s = String(value ?? "").trim();
  if (!s) return "";
  const m = s.match(/(오전|오후|AM|PM|am|pm)?\s*(\d{1,2})\s*[:시]\s*(\d{1,2})?/);
  if (!m) return "";
  let h = Number(m[2]);
  const mm = Number(m[3] || 0);
  const ap = (m[1] || "").toLowerCase();
  if (isNaN(h) || h > 24 || isNaN(mm) || mm > 59) return "";
  if (ap === "오후" || ap === "pm") {
    if (h < 12) h += 12;
  } else if (ap === "오전" || ap === "am") {
    if (h === 12) h = 0;
  }
  if (h === 24) h = 0;
  return `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/** 차량번호는 띄어쓰기만 지우고 글자는 그대로 둡니다. (예: "146 하 4160" → "146하4160") */
function normPlate(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, "").replace(/[·ㆍ]/g, "").slice(0, 20);
}

function normPhone(value: unknown): string {
  const s = String(value ?? "").trim();
  if (!s) return "";
  const digits = s.replace(/[^\d]/g, "");
  if (digits.length < 8) return "";
  if (digits.length === 11) return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) {
    return digits.startsWith("02")
      ? `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6)}`
      : `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return s.slice(0, 20);
}

function normRrn(value: unknown): string {
  const s = String(value ?? "").trim();
  if (!s) return "";
  const m = s.match(/(\d{6})\s*[-–]?\s*(\d{7})/);
  if (!m) return s.slice(0, 20);
  return `${m[1]}-${m[2]}`;
}

/** 숫자만 남깁니다. (금액) */
function normMoney(value: unknown): string {
  const digits = String(value ?? "").replace(/[^\d]/g, "");
  if (!digits) return "";
  const n = Number.parseInt(digits, 10);
  if (!Number.isFinite(n) || n <= 0 || n >= 1_000_000_000) return "";
  return String(n);
}

function readGeminiText(payload: unknown): string {
  const cand = (payload as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })
    ?.candidates?.[0];
  return (cand?.content?.parts || []).map((p) => p?.text || "").join("");
}

/* ------------------------------------------------------------ 요청 제한 */
const hits = new Map<string, { count: number; reset: number }>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const cur = hits.get(ip);
  if (!cur || cur.reset < now) {
    if (hits.size > 500) hits.clear();
    hits.set(ip, { count: 1, reset: now + RATE_WINDOW_MS });
    return false;
  }
  cur.count += 1;
  return cur.count > RATE_LIMIT;
}

/* ---------------------------------------------------------------- 핸들러 */
Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, error: "POST 요청만 받습니다." }, 405);

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    req.headers.get("cf-connecting-ip") || "unknown";
  if (rateLimited(ip)) {
    return json({ ok: false, error: "잠시 뒤에 다시 시도해 주세요. (요청이 너무 많습니다)" }, 429);
  }

  let body: { images?: Array<{ base64?: string; dataUrl?: string; mimeType?: string }> };
  try {
    body = await req.json();
  } catch (_e) {
    return json({ ok: false, error: "요청 형식이 올바르지 않습니다." }, 400);
  }

  const images: ImageInput[] = [];
  for (const raw of Array.isArray(body.images) ? body.images.slice(0, MAX_IMAGES) : []) {
    const fromDataUrl = String(raw?.dataUrl || "").replace(/^data:image\/[\w.+-]+;base64,/i, "");
    const base64 = String(raw?.base64 || fromDataUrl).replace(/\s+/g, "");
    if (base64.length < 200) continue;
    if (base64.length > MAX_IMAGE_BASE64) {
      return json({ ok: false, error: "사진 한 장이 너무 큽니다. 다시 찍어 주세요." }, 413);
    }
    const mime = /^image\/(jpeg|jpg|png|webp)$/i.test(String(raw?.mimeType || ""))
      ? String(raw?.mimeType)
      : "image/jpeg";
    images.push({ base64, mimeType: mime });
  }
  if (!images.length) return json({ ok: false, error: "사진이 없습니다." }, 400);

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) {
    console.error("GEMINI_API_KEY is not set");
    return json({ ok: false, error: "AI 키가 설정되지 않았습니다. (GEMINI_API_KEY)" }, 500);
  }

  const parts: Array<Record<string, unknown>> = [{
    text: [
      "첨부한 사진은 화성렌트카의 종이 임대 계약서(또는 요금표)이다. 사진에서 읽은 값을 JSON으로 정리해라.",
      images.length > 1 ? `사진은 ${images.length}장이다. 여러 장에 나뉜 내용을 하나로 합쳐라.` : "",
      "읽을 항목: 임차인 성명·주민번호·연락처·주소·운전면허번호, 차종·차량번호,",
      "출발 날짜/시간, 반납 날짜/시간, 총 사용기간, 사고접수번호, 사고일시, 보험사, 보험 담당자·연락처,",
      "피해차종·피해차량번호, 정비공장·담당자·연락처, 적용요금(1일 대여료, 요금표에 있을 때), 메모.",
    ].filter(Boolean).join(" "),
  }];
  for (const img of images) {
    parts.push({ inline_data: { mime_type: img.mimeType, data: img.base64 } });
  }

  let geminiRes: Response;
  try {
    geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${
        encodeURIComponent(apiKey)
      }`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
        body: JSON.stringify({
          system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{ role: "user", parts }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 1500,
            response_mime_type: "application/json",
            response_schema: RESPONSE_SCHEMA,
          },
        }),
      },
    );
  } catch (e) {
    console.error("gemini fetch failed", e);
    return json({ ok: false, error: "AI 인식 서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요." }, 502);
  }

  if (!geminiRes.ok) {
    const detail = await geminiRes.text().catch(() => "");
    console.error("gemini error", geminiRes.status, detail.slice(0, 300));
    return json({
      ok: false,
      error: geminiRes.status === 429
        ? "AI 사용량이 잠시 한도에 걸렸습니다. 1분 뒤 다시 시도해 주세요."
        : "AI가 사진을 읽지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
    }, 502);
  }

  const payload = await geminiRes.json();
  const text = readGeminiText(payload);
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch (_e) {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        parsed = JSON.parse(m[0]) as Record<string, unknown>;
      } catch (_e2) {
        parsed = {};
      }
    }
  }
  if (!parsed || typeof parsed !== "object") {
    return json({ ok: false, error: "AI 응답을 이해하지 못했습니다. 다시 시도해 주세요." }, 502);
  }

  const fields: Record<string, string> = {
    renter_name: clip(parsed.renter_name, 40),
    renter_rrn: normRrn(parsed.renter_rrn),
    renter_phone: normPhone(parsed.renter_phone),
    renter_addr: clip(parsed.renter_addr, 120),
    renter_lic: clip(parsed.renter_lic, 20),
    car_model: clip(parsed.car_model, 30),
    car_no: normPlate(parsed.car_no),
    out_date: normDate(parsed.out_date),
    out_time: normTime(parsed.out_time),
    in_date: normDate(parsed.in_date),
    in_time: normTime(parsed.in_time),
    total_period: clip(parsed.total_period, 20),
    acc_no: clip(parsed.acc_no, 30),
    acc_date: normDate(parsed.acc_date),
    acc_time: normTime(parsed.acc_time),
    ins_company: clip(parsed.ins_company, 30),
    ins_staff: clip(parsed.ins_staff, 30),
    ins_staff_tel: normPhone(parsed.ins_staff_tel),
    damage_model: clip(parsed.damage_model, 30),
    damage_no: normPlate(parsed.damage_no),
    garage: clip(parsed.garage, 40),
    garage_staff: clip(parsed.garage_staff, 30),
    garage_tel: normPhone(parsed.garage_tel),
    daily_rate: normMoney(parsed.daily_rate),
    memo: clip(parsed.memo, 200),
  };

  const found = Object.keys(fields).filter((k) => fields[k]);
  const missing = Object.keys(fields).filter((k) => !fields[k] && FIELD_LABELS[k]);
  const conf = Number(parsed.confidence);

  return json({
    ok: true,
    fields,
    found,
    missing,
    missing_labels: missing.map((k) => FIELD_LABELS[k]),
    confidence: Number.isFinite(conf) ? Math.min(1, Math.max(0, conf)) : 0,
    note: clip(parsed.note, 160),
    model: MODEL,
  });
});
