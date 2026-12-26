import { NextRequest } from "next/server";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * GET /api/cron/keep-alive — کرون روزانه‌ی Vercel (vercel.json).
 *
 * Supabase پروژه‌ی رایگان را بعد از ۷ روز بی‌استفادگی متوقف می‌کند و همین کل
 * داشبورد را خواباند (۲ نوامبر ۲۰۲۶). چند کوئری خواندنی سبک، فعالیت روزانه
 * می‌سازد. هیچ داده‌ای برنمی‌گرداند.
 *
 * اگر CRON_SECRET تنظیم باشد، Vercel خودش آن را در هدر Authorization می‌فرستد.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false }, { status: 401 });
  }
  try {
    const store = getStore();
    await store.listCampaigns();
    await store.listLeads({ limit: 1 });
    return Response.json({ ok: true });
  } catch (err) {
    console.error("[keep-alive] دیتابیس جواب نداد:", err);
    return Response.json({ ok: false }, { status: 503 });
  }
}
