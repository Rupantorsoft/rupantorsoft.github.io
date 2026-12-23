"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import type { SyncApi } from "./outbox";

/** Binds the outbox to Supabase: the create_pos_sale RPC, and contact inserts that ignore replays. */
export function supabaseSyncApi(supabase: SupabaseClient<Database>): SyncApi {
  return {
    createSale: async (args) => {
      // Amounts are sent as exact decimal STRINGS ("392.50"); PostgREST casts them to NUMERIC without
      // passing through a float. The generated types say `number` for numeric parameters, hence the cast.
      const rpcArgs = {
        ...args,
        p_items: args.p_items as unknown as Json,
        p_payments: args.p_payments as unknown as Json,
      } as unknown as Database["public"]["Functions"]["create_pos_sale"]["Args"];
      const { data, error } = await supabase.rpc("create_pos_sale", rpcArgs);
      return { data, error: error ? { code: error.code, message: error.message } : null };
    },
    insertContact: async (row) => {
      const { error } = await supabase
        .from("contacts")
        .upsert(row as Database["public"]["Tables"]["contacts"]["Insert"], { onConflict: "id", ignoreDuplicates: true });
      return { error: error ? { code: error.code, message: error.message } : null };
    },
    findCustomerByPhone: async (businessId, phone) => {
      const { data, error } = await supabase
        .from("contacts")
        .select("id, name, name_bn, phone")
        .eq("business_id", businessId)
        .eq("contact_type", "customer")
        .eq("phone", phone)
        .maybeSingle();
      return {
        data: data ? { id: data.id, name: data.name, nameBn: data.name_bn, phone: data.phone } : null,
        error: error ? { code: error.code, message: error.message } : null,
      };
    },
  };
}
