import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// ============================================================================
// CẤU HÌNH KẾT NỐI SUPABASE (Điền thông tin Project của bạn hoặc đặt biến môi trường)
// Khi deploy lên Cloudflare Pages / Vercel, bạn có thể đặt biến môi trường:
//   VITE_SUPABASE_URL
//   VITE_SUPABASE_ANON_KEY
// Hoặc điền trực tiếp vào 2 hằng số bên dưới trước khi build tĩnh.
// ============================================================================
export const SUPABASE_URL: string =
  import.meta.env.VITE_SUPABASE_URL || 'https://cmlwrdwrrzquauzxwayb.supabase.co';

export const SUPABASE_ANON_KEY: string =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNtbHdyZHdycnpxdWF1enh3YXliIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5NTI3MjcsImV4cCI6MjExMTUyODcyN30.CzQ1PO5ByypwaaUHv0iS-EE_hnUG_n2-jq5k4oqFFpI';

export const isSupabaseConfigured: boolean =
  Boolean(SUPABASE_URL) &&
  Boolean(SUPABASE_ANON_KEY) &&
  SUPABASE_URL !== 'YOUR_SUPABASE_URL' &&
  SUPABASE_ANON_KEY !== 'YOUR_SUPABASE_ANON_KEY' &&
  /^https?:\/\//i.test(SUPABASE_URL);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })
  : null;
