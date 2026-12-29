import { createClient } from '@supabase/supabase-js';
import { config } from './env.js';

// Admin client with service role key (bypasses RLS)
export const supabaseAdmin = createClient(
  config.supabase.url,
  config.supabase.serviceRoleKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

// Regular client with anon key (respects RLS)
export const supabase = createClient(
  config.supabase.url,
  config.supabase.anonKey
);

/**
 * Get Supabase client with user's access token
 * @param {string} accessToken - User's JWT access token
 * @returns {object} Supabase client authenticated as the user
 */
export const getSupabaseClient = (accessToken) => {
  return createClient(config.supabase.url, config.supabase.anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
};
