// The browser loads supabase-js from esm.sh; reuse the npm package's types for type checking.
declare module 'https://esm.sh/@supabase/supabase-js@2' {
  export * from '@supabase/supabase-js';
}
