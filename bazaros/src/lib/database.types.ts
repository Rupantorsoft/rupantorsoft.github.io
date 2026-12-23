
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "accounts": {
                  Row: {
                    "account_number": string | null,"account_type": Database["public"]['Enums']["account_type"],"bank_name": string | null,"branch_id": string | null,"business_id": string,"created_at": string,"id": string,"is_active": boolean,"is_default": boolean,"name": string,"name_bn": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_number"?: string | null,"account_type": Database["public"]['Enums']["account_type"],"bank_name"?: string | null,"branch_id"?: string | null,"business_id": string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_default"?: boolean,"name": string,"name_bn"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "account_number"?: string | null,"account_type"?: Database["public"]['Enums']["account_type"],"bank_name"?: string | null,"branch_id"?: string | null,"business_id"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_default"?: boolean,"name"?: string,"name_bn"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "accounts_branch_id_business_id_fkey"
      columns: ["branch_id","business_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "accounts_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"business_id": string,"created_at": string,"entity_id": string | null,"entity_type": string,"id": number,"new_data": Json | null,"old_data": Json | null,"reason": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"business_id": string,"created_at"?: string,"entity_id"?: string | null,"entity_type": string,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null,"reason"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"business_id"?: string,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null,"reason"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_logs_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"branches": {
                  Row: {
                    "address": string | null,"business_id": string,"code": string,"created_at": string,"id": string,"is_active": boolean,"is_default": boolean,"name": string,"name_bn": string | null,"phone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"business_id": string,"code"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_default"?: boolean,"name": string,"name_bn"?: string | null,"phone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"business_id"?: string,"code"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_default"?: boolean,"name"?: string,"name_bn"?: string | null,"phone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "branches_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"business_invites": {
                  Row: {
                    "business_id": string,"created_at": string,"email": string,"id": string,"invited_by": string | null,"role": Database["public"]['Enums']["member_role"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"created_at"?: string,"email": string,"id"?: string,"invited_by"?: string | null,"role": Database["public"]['Enums']["member_role"],"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"email"?: string,"id"?: string,"invited_by"?: string | null,"role"?: Database["public"]['Enums']["member_role"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_invites_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"business_members": {
                  Row: {
                    "branch_id": string | null,"business_id": string,"created_at": string,"display_name": string | null,"id": string,"is_active": boolean,"role": Database["public"]['Enums']["member_role"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id"?: string | null,"business_id": string,"created_at"?: string,"display_name"?: string | null,"id"?: string,"is_active"?: boolean,"role": Database["public"]['Enums']["member_role"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "branch_id"?: string | null,"business_id"?: string,"created_at"?: string,"display_name"?: string | null,"id"?: string,"is_active"?: boolean,"role"?: Database["public"]['Enums']["member_role"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_members_branch_id_business_id_fkey"
      columns: ["branch_id","business_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "business_members_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"businesses": {
                  Row: {
                    "address": string | null,"allow_negative_stock": boolean,"business_type": Database["public"]['Enums']["business_type"],"cod_inside_dhaka_charge": number,"cod_outside_dhaka_charge": number,"created_at": string,"created_by": string | null,"currency": string,"default_locale": string,"email": string | null,"id": string,"logo_url": string | null,"name": string,"name_bn": string | null,"phone": string | null,"receipt_footer": string | null,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"allow_negative_stock"?: boolean,"business_type": Database["public"]['Enums']["business_type"],"cod_inside_dhaka_charge"?: number,"cod_outside_dhaka_charge"?: number,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"default_locale"?: string,"email"?: string | null,"id"?: string,"logo_url"?: string | null,"name": string,"name_bn"?: string | null,"phone"?: string | null,"receipt_footer"?: string | null,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"allow_negative_stock"?: boolean,"business_type"?: Database["public"]['Enums']["business_type"],"cod_inside_dhaka_charge"?: number,"cod_outside_dhaka_charge"?: number,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"default_locale"?: string,"email"?: string | null,"id"?: string,"logo_url"?: string | null,"name"?: string,"name_bn"?: string | null,"phone"?: string | null,"receipt_footer"?: string | null,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"cash_ledger": {
                  Row: {
                    "account_id": string,"amount": number,"business_id": string,"cod_shipment_id": string | null,"contact_id": string | null,"created_at": string,"created_by": string | null,"entry_date": string,"entry_type": Database["public"]['Enums']["ledger_entry_type"],"expense_id": string | null,"id": number,"invoice_id": string | null,"memo": string | null,"occurred_at": string,"register_session_id": string | null,"sale_id": string | null,"transfer_group_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"amount": number,"business_id": string,"cod_shipment_id"?: string | null,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"entry_date": string,"entry_type": Database["public"]['Enums']["ledger_entry_type"],"expense_id"?: string | null,"id"?: never,"invoice_id"?: string | null,"memo"?: string | null,"occurred_at"?: string,"register_session_id"?: string | null,"sale_id"?: string | null,"transfer_group_id"?: string | null
                  }
                  Update: {
                    "account_id"?: string,"amount"?: number,"business_id"?: string,"cod_shipment_id"?: string | null,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"entry_date"?: string,"entry_type"?: Database["public"]['Enums']["ledger_entry_type"],"expense_id"?: string | null,"id"?: never,"invoice_id"?: string | null,"memo"?: string | null,"occurred_at"?: string,"register_session_id"?: string | null,"sale_id"?: string | null,"transfer_group_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "cash_ledger_account_id_business_id_fkey"
      columns: ["account_id","business_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "cash_ledger_account_id_business_id_fkey"
      columns: ["account_id","business_id"]
isOneToOne: false
      referencedRelation: "v_account_balances"
      referencedColumns: ["account_id","business_id"]
    },{
      foreignKeyName: "cash_ledger_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cash_ledger_cod_shipment_id_business_id_fkey"
      columns: ["cod_shipment_id","business_id"]
isOneToOne: false
      referencedRelation: "cod_shipments"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "cash_ledger_cod_shipment_id_business_id_fkey"
      columns: ["cod_shipment_id","business_id"]
isOneToOne: false
      referencedRelation: "v_cod_receivables"
      referencedColumns: ["cod_shipment_id","business_id"]
    },{
      foreignKeyName: "cash_ledger_contact_id_business_id_fkey"
      columns: ["contact_id","business_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "cash_ledger_contact_id_business_id_fkey"
      columns: ["contact_id","business_id"]
isOneToOne: false
      referencedRelation: "v_contact_dues"
      referencedColumns: ["contact_id","business_id"]
    },{
      foreignKeyName: "cash_ledger_expense_id_business_id_fkey"
      columns: ["expense_id","business_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "cash_ledger_invoice_id_business_id_fkey"
      columns: ["invoice_id","business_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "cash_ledger_invoice_id_business_id_fkey"
      columns: ["invoice_id","business_id"]
isOneToOne: false
      referencedRelation: "v_invoice_balances"
      referencedColumns: ["invoice_id","business_id"]
    },{
      foreignKeyName: "cash_ledger_register_session_id_business_id_fkey"
      columns: ["register_session_id","business_id"]
isOneToOne: false
      referencedRelation: "register_sessions"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "cash_ledger_register_session_id_business_id_fkey"
      columns: ["register_session_id","business_id"]
isOneToOne: false
      referencedRelation: "v_register_sessions"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "cash_ledger_sale_id_business_id_fkey"
      columns: ["sale_id","business_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"categories": {
                  Row: {
                    "business_id": string,"created_at": string,"id": string,"name": string,"name_bn": string | null,"parent_id": string | null,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"created_at"?: string,"id"?: string,"name": string,"name_bn"?: string | null,"parent_id"?: string | null,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"id"?: string,"name"?: string,"name_bn"?: string | null,"parent_id"?: string | null,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "categories_parent_id_business_id_fkey"
      columns: ["parent_id","business_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"cod_shipments": {
                  Row: {
                    "business_id": string,"cod_amount": number,"courier_fee": number | null,"courier_name": string,"created_at": string,"delivered_at": string | null,"delivery_zone": Database["public"]['Enums']["delivery_zone"],"dispatched_at": string | null,"id": string,"notes": string | null,"recipient_address": string | null,"recipient_name": string | null,"recipient_phone": string | null,"returned_at": string | null,"sale_id": string,"settled_at": string | null,"status": Database["public"]['Enums']["cod_status"],"tracking_code": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"cod_amount": number,"courier_fee"?: number | null,"courier_name": string,"created_at"?: string,"delivered_at"?: string | null,"delivery_zone": Database["public"]['Enums']["delivery_zone"],"dispatched_at"?: string | null,"id"?: string,"notes"?: string | null,"recipient_address"?: string | null,"recipient_name"?: string | null,"recipient_phone"?: string | null,"returned_at"?: string | null,"sale_id": string,"settled_at"?: string | null,"status"?: Database["public"]['Enums']["cod_status"],"tracking_code"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"cod_amount"?: number,"courier_fee"?: number | null,"courier_name"?: string,"created_at"?: string,"delivered_at"?: string | null,"delivery_zone"?: Database["public"]['Enums']["delivery_zone"],"dispatched_at"?: string | null,"id"?: string,"notes"?: string | null,"recipient_address"?: string | null,"recipient_name"?: string | null,"recipient_phone"?: string | null,"returned_at"?: string | null,"sale_id"?: string,"settled_at"?: string | null,"status"?: Database["public"]['Enums']["cod_status"],"tracking_code"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cod_shipments_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cod_shipments_sale_id_business_id_fkey"
      columns: ["sale_id","business_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"contacts": {
                  Row: {
                    "address": string | null,"business_id": string,"company": string | null,"contact_type": Database["public"]['Enums']["contact_type"],"created_at": string,"credit_limit": number | null,"email": string | null,"id": string,"is_active": boolean,"name": string,"name_bn": string | null,"notes": string | null,"phone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"business_id": string,"company"?: string | null,"contact_type": Database["public"]['Enums']["contact_type"],"created_at"?: string,"credit_limit"?: number | null,"email"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"name_bn"?: string | null,"notes"?: string | null,"phone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"business_id"?: string,"company"?: string | null,"contact_type"?: Database["public"]['Enums']["contact_type"],"created_at"?: string,"credit_limit"?: number | null,"email"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"name_bn"?: string | null,"notes"?: string | null,"phone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contacts_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"document_counters": {
                  Row: {
                    "business_id": string,"doc_type": string,"next_value": number
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"doc_type": string,"next_value"?: number
                  }
                  Update: {
                    "business_id"?: string,"doc_type"?: string,"next_value"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_counters_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"expense_categories": {
                  Row: {
                    "business_id": string,"created_at": string,"id": string,"is_active": boolean,"name": string,"name_bn": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"name_bn"?: string | null
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"name_bn"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_categories_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"expenses": {
                  Row: {
                    "account_id": string,"amount": number,"branch_id": string | null,"business_id": string,"category_id": string,"contact_id": string | null,"created_at": string,"created_by": string | null,"description": string | null,"expense_date": string,"expense_no": string,"id": string,"receipt_url": string | null,"status": Database["public"]['Enums']["expense_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"amount": number,"branch_id"?: string | null,"business_id": string,"category_id": string,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"expense_date": string,"expense_no": string,"id"?: string,"receipt_url"?: string | null,"status"?: Database["public"]['Enums']["expense_status"]
                  }
                  Update: {
                    "account_id"?: string,"amount"?: number,"branch_id"?: string | null,"business_id"?: string,"category_id"?: string,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"expense_date"?: string,"expense_no"?: string,"id"?: string,"receipt_url"?: string | null,"status"?: Database["public"]['Enums']["expense_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "expenses_account_id_business_id_fkey"
      columns: ["account_id","business_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "expenses_account_id_business_id_fkey"
      columns: ["account_id","business_id"]
isOneToOne: false
      referencedRelation: "v_account_balances"
      referencedColumns: ["account_id","business_id"]
    },{
      foreignKeyName: "expenses_branch_id_business_id_fkey"
      columns: ["branch_id","business_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "expenses_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_category_id_business_id_fkey"
      columns: ["category_id","business_id"]
isOneToOne: false
      referencedRelation: "expense_categories"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "expenses_contact_id_business_id_fkey"
      columns: ["contact_id","business_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "expenses_contact_id_business_id_fkey"
      columns: ["contact_id","business_id"]
isOneToOne: false
      referencedRelation: "v_contact_dues"
      referencedColumns: ["contact_id","business_id"]
    }
                  ]
                },"invoice_items": {
                  Row: {
                    "business_id": string,"cost_price": number,"description": string,"id": string,"invoice_id": string,"line_no": number,"line_total": number,"quantity": number,"unit_price": number,"variant_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"cost_price"?: number,"description": string,"id"?: string,"invoice_id": string,"line_no": number,"line_total": number,"quantity": number,"unit_price": number,"variant_id"?: string | null
                  }
                  Update: {
                    "business_id"?: string,"cost_price"?: number,"description"?: string,"id"?: string,"invoice_id"?: string,"line_no"?: number,"line_total"?: number,"quantity"?: number,"unit_price"?: number,"variant_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_items_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoice_items_invoice_id_business_id_fkey"
      columns: ["invoice_id","business_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "invoice_items_invoice_id_business_id_fkey"
      columns: ["invoice_id","business_id"]
isOneToOne: false
      referencedRelation: "v_invoice_balances"
      referencedColumns: ["invoice_id","business_id"]
    },{
      foreignKeyName: "invoice_items_variant_id_business_id_fkey"
      columns: ["variant_id","business_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "invoice_items_variant_id_business_id_fkey"
      columns: ["variant_id","business_id"]
isOneToOne: false
      referencedRelation: "v_product_stock"
      referencedColumns: ["variant_id","business_id"]
    }
                  ]
                },"invoices": {
                  Row: {
                    "branch_id": string | null,"business_id": string,"contact_id": string,"created_at": string,"created_by": string | null,"discount_total": number,"due_date": string | null,"id": string,"invoice_no": string,"issue_date": string,"notes": string | null,"status": Database["public"]['Enums']["invoice_status"],"subtotal": number,"tax_total": number,"terms": string | null,"total": number,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id"?: string | null,"business_id": string,"contact_id": string,"created_at"?: string,"created_by"?: string | null,"discount_total"?: number,"due_date"?: string | null,"id"?: string,"invoice_no": string,"issue_date": string,"notes"?: string | null,"status"?: Database["public"]['Enums']["invoice_status"],"subtotal": number,"tax_total"?: number,"terms"?: string | null,"total": number,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "branch_id"?: string | null,"business_id"?: string,"contact_id"?: string,"created_at"?: string,"created_by"?: string | null,"discount_total"?: number,"due_date"?: string | null,"id"?: string,"invoice_no"?: string,"issue_date"?: string,"notes"?: string | null,"status"?: Database["public"]['Enums']["invoice_status"],"subtotal"?: number,"tax_total"?: number,"terms"?: string | null,"total"?: number,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoices_branch_id_business_id_fkey"
      columns: ["branch_id","business_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "invoices_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_contact_id_business_id_fkey"
      columns: ["contact_id","business_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "invoices_contact_id_business_id_fkey"
      columns: ["contact_id","business_id"]
isOneToOne: false
      referencedRelation: "v_contact_dues"
      referencedColumns: ["contact_id","business_id"]
    }
                  ]
                },"product_variants": {
                  Row: {
                    "attributes": NonNullable<Json>,"barcode": string | null,"business_id": string,"cost_price": number,"created_at": string,"id": string,"is_active": boolean,"low_stock_threshold": number,"name": string,"name_bn": string | null,"product_id": string,"sale_price": number,"sku": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attributes"?: NonNullable<Json>,"barcode"?: string | null,"business_id": string,"cost_price"?: number,"created_at"?: string,"id"?: string,"is_active"?: boolean,"low_stock_threshold"?: number,"name"?: string,"name_bn"?: string | null,"product_id": string,"sale_price": number,"sku": string,"updated_at"?: string
                  }
                  Update: {
                    "attributes"?: NonNullable<Json>,"barcode"?: string | null,"business_id"?: string,"cost_price"?: number,"created_at"?: string,"id"?: string,"is_active"?: boolean,"low_stock_threshold"?: number,"name"?: string,"name_bn"?: string | null,"product_id"?: string,"sale_price"?: number,"sku"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_variants_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_variants_product_id_business_id_fkey"
      columns: ["product_id","business_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"products": {
                  Row: {
                    "business_id": string,"category_id": string | null,"created_at": string,"description": string | null,"id": string,"image_url": string | null,"is_active": boolean,"name": string,"name_bn": string | null,"track_stock": boolean,"unit": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"category_id"?: string | null,"created_at"?: string,"description"?: string | null,"id"?: string,"image_url"?: string | null,"is_active"?: boolean,"name": string,"name_bn"?: string | null,"track_stock"?: boolean,"unit"?: string,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"category_id"?: string | null,"created_at"?: string,"description"?: string | null,"id"?: string,"image_url"?: string | null,"is_active"?: boolean,"name"?: string,"name_bn"?: string | null,"track_stock"?: boolean,"unit"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "products_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "products_category_id_business_id_fkey"
      columns: ["category_id","business_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"register_sessions": {
                  Row: {
                    "account_id": string,"branch_id": string,"business_id": string,"closed_at": string | null,"closed_by": string | null,"closing_note": string | null,"counted_cash": number | null,"created_at": string,"expected_cash": number | null,"id": string,"opened_at": string,"opened_by": string,"opening_float": number,"status": Database["public"]['Enums']["register_status"],"variance": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"branch_id": string,"business_id": string,"closed_at"?: string | null,"closed_by"?: string | null,"closing_note"?: string | null,"counted_cash"?: number | null,"created_at"?: string,"expected_cash"?: number | null,"id"?: string,"opened_at"?: string,"opened_by": string,"opening_float": number,"status"?: Database["public"]['Enums']["register_status"],"variance"?: never
                  }
                  Update: {
                    "account_id"?: string,"branch_id"?: string,"business_id"?: string,"closed_at"?: string | null,"closed_by"?: string | null,"closing_note"?: string | null,"counted_cash"?: number | null,"created_at"?: string,"expected_cash"?: number | null,"id"?: string,"opened_at"?: string,"opened_by"?: string,"opening_float"?: number,"status"?: Database["public"]['Enums']["register_status"],"variance"?: never
                  }
                  Relationships: [
                    {
      foreignKeyName: "register_sessions_account_id_business_id_fkey"
      columns: ["account_id","business_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "register_sessions_account_id_business_id_fkey"
      columns: ["account_id","business_id"]
isOneToOne: false
      referencedRelation: "v_account_balances"
      referencedColumns: ["account_id","business_id"]
    },{
      foreignKeyName: "register_sessions_branch_id_business_id_fkey"
      columns: ["branch_id","business_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "register_sessions_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"rpc_idempotency": {
                  Row: {
                    "business_id": string,"client_ref": string,"created_at": string,"result": Json | null,"rpc_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"client_ref": string,"created_at"?: string,"result"?: Json | null,"rpc_name": string
                  }
                  Update: {
                    "business_id"?: string,"client_ref"?: string,"created_at"?: string,"result"?: Json | null,"rpc_name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rpc_idempotency_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"sale_items": {
                  Row: {
                    "business_id": string,"cost_price": number,"discount": number,"id": string,"item_name": string,"item_name_bn": string | null,"line_no": number,"line_total": number,"list_price": number,"quantity": number,"sale_id": string,"unit_price": number,"variant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"cost_price": number,"discount"?: number,"id"?: string,"item_name": string,"item_name_bn"?: string | null,"line_no": number,"line_total": number,"list_price": number,"quantity": number,"sale_id": string,"unit_price": number,"variant_id": string
                  }
                  Update: {
                    "business_id"?: string,"cost_price"?: number,"discount"?: number,"id"?: string,"item_name"?: string,"item_name_bn"?: string | null,"line_no"?: number,"line_total"?: number,"list_price"?: number,"quantity"?: number,"sale_id"?: string,"unit_price"?: number,"variant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sale_items_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_items_sale_id_business_id_fkey"
      columns: ["sale_id","business_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "sale_items_variant_id_business_id_fkey"
      columns: ["variant_id","business_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "sale_items_variant_id_business_id_fkey"
      columns: ["variant_id","business_id"]
isOneToOne: false
      referencedRelation: "v_product_stock"
      referencedColumns: ["variant_id","business_id"]
    }
                  ]
                },"sale_payments": {
                  Row: {
                    "account_id": string | null,"amount": number,"business_id": string,"id": string,"method": Database["public"]['Enums']["payment_method"],"reference": string | null,"sale_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id"?: string | null,"amount": number,"business_id": string,"id"?: string,"method": Database["public"]['Enums']["payment_method"],"reference"?: string | null,"sale_id": string
                  }
                  Update: {
                    "account_id"?: string | null,"amount"?: number,"business_id"?: string,"id"?: string,"method"?: Database["public"]['Enums']["payment_method"],"reference"?: string | null,"sale_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sale_payments_account_id_business_id_fkey"
      columns: ["account_id","business_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "sale_payments_account_id_business_id_fkey"
      columns: ["account_id","business_id"]
isOneToOne: false
      referencedRelation: "v_account_balances"
      referencedColumns: ["account_id","business_id"]
    },{
      foreignKeyName: "sale_payments_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_payments_sale_id_business_id_fkey"
      columns: ["sale_id","business_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"sales": {
                  Row: {
                    "amount_tendered": number | null,"branch_id": string,"business_date": string,"business_id": string,"change_due": number | null,"client_sale_id": string,"contact_id": string | null,"created_by": string | null,"delivery_charge": number,"discount_total": number,"id": string,"notes": string | null,"receipt_no": string,"register_session_id": string | null,"sold_at": string,"status": Database["public"]['Enums']["sale_status"],"subtotal": number,"synced_at": string,"total": number,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_tendered"?: number | null,"branch_id": string,"business_date": string,"business_id": string,"change_due"?: number | null,"client_sale_id": string,"contact_id"?: string | null,"created_by"?: string | null,"delivery_charge"?: number,"discount_total"?: number,"id"?: string,"notes"?: string | null,"receipt_no": string,"register_session_id"?: string | null,"sold_at": string,"status"?: Database["public"]['Enums']["sale_status"],"subtotal": number,"synced_at"?: string,"total": number,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "amount_tendered"?: number | null,"branch_id"?: string,"business_date"?: string,"business_id"?: string,"change_due"?: number | null,"client_sale_id"?: string,"contact_id"?: string | null,"created_by"?: string | null,"delivery_charge"?: number,"discount_total"?: number,"id"?: string,"notes"?: string | null,"receipt_no"?: string,"register_session_id"?: string | null,"sold_at"?: string,"status"?: Database["public"]['Enums']["sale_status"],"subtotal"?: number,"synced_at"?: string,"total"?: number,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sales_branch_id_business_id_fkey"
      columns: ["branch_id","business_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "sales_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_contact_id_business_id_fkey"
      columns: ["contact_id","business_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "sales_contact_id_business_id_fkey"
      columns: ["contact_id","business_id"]
isOneToOne: false
      referencedRelation: "v_contact_dues"
      referencedColumns: ["contact_id","business_id"]
    },{
      foreignKeyName: "sales_register_session_id_business_id_fkey"
      columns: ["register_session_id","business_id"]
isOneToOne: false
      referencedRelation: "register_sessions"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "sales_register_session_id_business_id_fkey"
      columns: ["register_session_id","business_id"]
isOneToOne: false
      referencedRelation: "v_register_sessions"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"stock_movements": {
                  Row: {
                    "branch_id": string,"business_date": string,"business_id": string,"contact_id": string | null,"created_at": string,"created_by": string | null,"id": number,"invoice_id": string | null,"movement_type": Database["public"]['Enums']["stock_movement_type"],"occurred_at": string,"quantity": number,"reason": string | null,"sale_id": string | null,"sale_item_id": string | null,"unit_cost": number,"variant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id": string,"business_date": string,"business_id": string,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: never,"invoice_id"?: string | null,"movement_type": Database["public"]['Enums']["stock_movement_type"],"occurred_at"?: string,"quantity": number,"reason"?: string | null,"sale_id"?: string | null,"sale_item_id"?: string | null,"unit_cost"?: number,"variant_id": string
                  }
                  Update: {
                    "branch_id"?: string,"business_date"?: string,"business_id"?: string,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: never,"invoice_id"?: string | null,"movement_type"?: Database["public"]['Enums']["stock_movement_type"],"occurred_at"?: string,"quantity"?: number,"reason"?: string | null,"sale_id"?: string | null,"sale_item_id"?: string | null,"unit_cost"?: number,"variant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_movements_branch_id_business_id_fkey"
      columns: ["branch_id","business_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "stock_movements_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_movements_contact_id_business_id_fkey"
      columns: ["contact_id","business_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "stock_movements_contact_id_business_id_fkey"
      columns: ["contact_id","business_id"]
isOneToOne: false
      referencedRelation: "v_contact_dues"
      referencedColumns: ["contact_id","business_id"]
    },{
      foreignKeyName: "stock_movements_invoice_id_business_id_fkey"
      columns: ["invoice_id","business_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "stock_movements_invoice_id_business_id_fkey"
      columns: ["invoice_id","business_id"]
isOneToOne: false
      referencedRelation: "v_invoice_balances"
      referencedColumns: ["invoice_id","business_id"]
    },{
      foreignKeyName: "stock_movements_sale_id_business_id_fkey"
      columns: ["sale_id","business_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "stock_movements_sale_item_id_business_id_fkey"
      columns: ["sale_item_id","business_id"]
isOneToOne: false
      referencedRelation: "sale_items"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "stock_movements_variant_id_business_id_fkey"
      columns: ["variant_id","business_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "stock_movements_variant_id_business_id_fkey"
      columns: ["variant_id","business_id"]
isOneToOne: false
      referencedRelation: "v_product_stock"
      referencedColumns: ["variant_id","business_id"]
    }
                  ]
                },"subscription_payments": {
                  Row: {
                    "amount": number,"business_id": string,"created_at": string,"currency": string,"failure_reason": string | null,"id": string,"initiated_by": string | null,"paid_at": string | null,"period": Database["public"]['Enums']["billing_period"],"period_end": string | null,"period_start": string | null,"plan": Database["public"]['Enums']["subscription_plan"],"provider": Database["public"]['Enums']["billing_provider"],"provider_payload": Json | null,"provider_payment_id": string | null,"provider_trx_id": string | null,"status": Database["public"]['Enums']["subscription_payment_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"business_id": string,"created_at"?: string,"currency"?: string,"failure_reason"?: string | null,"id"?: string,"initiated_by"?: string | null,"paid_at"?: string | null,"period": Database["public"]['Enums']["billing_period"],"period_end"?: string | null,"period_start"?: string | null,"plan": Database["public"]['Enums']["subscription_plan"],"provider": Database["public"]['Enums']["billing_provider"],"provider_payload"?: Json | null,"provider_payment_id"?: string | null,"provider_trx_id"?: string | null,"status"?: Database["public"]['Enums']["subscription_payment_status"],"updated_at"?: string
                  }
                  Update: {
                    "amount"?: number,"business_id"?: string,"created_at"?: string,"currency"?: string,"failure_reason"?: string | null,"id"?: string,"initiated_by"?: string | null,"paid_at"?: string | null,"period"?: Database["public"]['Enums']["billing_period"],"period_end"?: string | null,"period_start"?: string | null,"plan"?: Database["public"]['Enums']["subscription_plan"],"provider"?: Database["public"]['Enums']["billing_provider"],"provider_payload"?: Json | null,"provider_payment_id"?: string | null,"provider_trx_id"?: string | null,"status"?: Database["public"]['Enums']["subscription_payment_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscription_payments_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"subscriptions": {
                  Row: {
                    "amount": number,"business_id": string,"canceled_at": string | null,"created_at": string,"current_period_end": string | null,"current_period_start": string | null,"id": string,"plan": Database["public"]['Enums']["subscription_plan"],"provider": Database["public"]['Enums']["billing_provider"] | null,"provider_customer_ref": string | null,"provider_payment_ref": string | null,"status": Database["public"]['Enums']["subscription_status"],"trial_ends_at": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number,"business_id": string,"canceled_at"?: string | null,"created_at"?: string,"current_period_end"?: string | null,"current_period_start"?: string | null,"id"?: string,"plan"?: Database["public"]['Enums']["subscription_plan"],"provider"?: Database["public"]['Enums']["billing_provider"] | null,"provider_customer_ref"?: string | null,"provider_payment_ref"?: string | null,"status"?: Database["public"]['Enums']["subscription_status"],"trial_ends_at"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "amount"?: number,"business_id"?: string,"canceled_at"?: string | null,"created_at"?: string,"current_period_end"?: string | null,"current_period_start"?: string | null,"id"?: string,"plan"?: Database["public"]['Enums']["subscription_plan"],"provider"?: Database["public"]['Enums']["billing_provider"] | null,"provider_customer_ref"?: string | null,"provider_payment_ref"?: string | null,"status"?: Database["public"]['Enums']["subscription_status"],"trial_ends_at"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscriptions_business_id_fkey"
      columns: ["business_id"]
isOneToOne: true
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "v_account_balances": {
                  Row: {
                    "account_id": string,"account_type": Database["public"]['Enums']["account_type"],"balance": number | null,"branch_id": string | null,"business_id": string,"entry_count": number | null,"is_active": boolean,"last_entry_at": string | null,"name": string,"name_bn": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "accounts_branch_id_business_id_fkey"
      columns: ["branch_id","business_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "accounts_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"v_cod_receivables": {
                  Row: {
                    "business_date": string,"business_id": string,"cod_amount": number,"cod_shipment_id": string,"courier_name": string,"delivery_zone": Database["public"]['Enums']["delivery_zone"],"receipt_no": string,"sale_id": string,"status": Database["public"]['Enums']["cod_status"],"tracking_code": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "cod_shipments_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cod_shipments_sale_id_business_id_fkey"
      columns: ["sale_id","business_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"v_contact_dues": {
                  Row: {
                    "business_id": string,"contact_id": string,"credit_limit": number | null,"name": string,"name_bn": string | null,"outstanding": number | null,"phone": string | null,"total_billed_due": number | null,"total_collected": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "contacts_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"v_customer_statement": {
                  Row: {
                    "business_id": string | null,"contact_id": string | null,"credit": number | null,"debit": number | null,"invoice_id": string | null,"kind": string | null,"memo": string | null,"occurred_at": string | null,"reference": string | null,"sale_id": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_daily_cash_flow": {
                  Row: {
                    "account_id": string,"account_name": string,"account_type": Database["public"]['Enums']["account_type"],"business_id": string,"closing_balance": number | null,"flow_date": string,"inflow": number | null,"net_change": number | null,"outflow": number | null,"transfers_net": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "cash_ledger_account_id_business_id_fkey"
      columns: ["account_id","business_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "cash_ledger_account_id_business_id_fkey"
      columns: ["account_id","business_id"]
isOneToOne: false
      referencedRelation: "v_account_balances"
      referencedColumns: ["account_id","business_id"]
    },{
      foreignKeyName: "cash_ledger_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"v_invoice_balances": {
                  Row: {
                    "amount_paid": number | null,"balance_due": number | null,"business_id": string,"contact_id": string,"due_date": string | null,"invoice_id": string,"invoice_no": string,"issue_date": string,"payment_status": string | null,"status": Database["public"]['Enums']["invoice_status"],"total": number
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "invoices_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_contact_id_business_id_fkey"
      columns: ["contact_id","business_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "invoices_contact_id_business_id_fkey"
      columns: ["contact_id","business_id"]
isOneToOne: false
      referencedRelation: "v_contact_dues"
      referencedColumns: ["contact_id","business_id"]
    }
                  ]
                },"v_product_stock": {
                  Row: {
                    "barcode": string | null,"branch_id": string | null,"business_id": string,"cost_price": number,"is_low_stock": boolean | null,"last_movement_at": string | null,"low_stock_threshold": number,"on_hand": number | null,"product_id": string,"product_name": string,"product_name_bn": string | null,"sale_price": number,"sku": string,"stock_value_at_cost": number | null,"track_stock": boolean,"unit": string,"variant_id": string,"variant_name": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "product_variants_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"v_profit_and_loss": {
                  Row: {
                    "business_id": string | null,"cogs": number | null,"courier_fees": number | null,"delivery_income": number | null,"gross_profit": number | null,"inventory_losses": number | null,"invoice_revenue": number | null,"net_profit": number | null,"operating_expenses": number | null,"period_date": string | null,"sales_revenue": number | null,"total_revenue": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_register_sessions": {
                  Row: {
                    "account_id": string,"branch_id": string,"business_id": string,"closed_at": string | null,"closed_by": string | null,"closing_note": string | null,"counted_cash": number | null,"created_at": string,"expected_cash": number | null,"expected_cash_live": number | null,"id": string,"opened_at": string,"opened_by": string,"opening_float": number,"status": Database["public"]['Enums']["register_status"],"variance": number | null
                  }
                  ComputedFields: never
                  Insert: {
                           "account_id"?: string | null,"branch_id"?: string | null,"business_id"?: string | null,"closed_at"?: string | null,"closed_by"?: string | null,"closing_note"?: string | null,"counted_cash"?: number | null,"created_at"?: string | null,"expected_cash"?: number | null,"expected_cash_live"?: never,"id"?: string | null,"opened_at"?: string | null,"opened_by"?: string | null,"opening_float"?: number | null,"status"?: Database["public"]['Enums']["register_status"] | null,"variance"?: number | null
                         }
                        Update: {
                           "account_id"?: string | null,"branch_id"?: string | null,"business_id"?: string | null,"closed_at"?: string | null,"closed_by"?: string | null,"closing_note"?: string | null,"counted_cash"?: number | null,"created_at"?: string | null,"expected_cash"?: number | null,"expected_cash_live"?: never,"id"?: string | null,"opened_at"?: string | null,"opened_by"?: string | null,"opening_float"?: number | null,"status"?: Database["public"]['Enums']["register_status"] | null,"variance"?: number | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "register_sessions_account_id_business_id_fkey"
      columns: ["account_id","business_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "register_sessions_account_id_business_id_fkey"
      columns: ["account_id","business_id"]
isOneToOne: false
      referencedRelation: "v_account_balances"
      referencedColumns: ["account_id","business_id"]
    },{
      foreignKeyName: "register_sessions_branch_id_business_id_fkey"
      columns: ["branch_id","business_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "register_sessions_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"v_sales_by_method": {
                  Row: {
                    "amount": number | null,"branch_id": string,"business_date": string,"business_id": string,"method": Database["public"]['Enums']["payment_method"],"sale_count": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "sales_branch_id_business_id_fkey"
      columns: ["branch_id","business_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "sales_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "attach_subscription_payment_ref":
{ Args: { "p_payment_id": string,"p_provider_payment_id": string }; Returns: undefined
                           },
"bazaros_accept_invites":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"bazaros_admin_business":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"bazaros_admin_businesses":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_search"?: string,"p_state"?: string }; Returns: {
              "business_type": Database["public"]['Enums']["business_type"],"created_at": string,"ends_at": string,"id": string,"name": string,"name_bn": string,"owner_email": string,"phone": string,"plan": Database["public"]['Enums']["subscription_plan"],"state": string,"total_count": number
            }[]
                           },
"bazaros_admin_overview":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"bazaros_admin_payments":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_status"?: Database["public"]['Enums']["subscription_payment_status"] }; Returns: {
              "amount": number,"business_id": string,"business_name": string,"created_at": string,"failure_reason": string,"id": string,"period": Database["public"]['Enums']["billing_period"],"plan": Database["public"]['Enums']["subscription_plan"],"provider": Database["public"]['Enums']["billing_provider"],"provider_trx_id": string,"status": Database["public"]['Enums']["subscription_payment_status"],"total_count": number
            }[]
                           },
"bazaros_admin_record_payment":
{ Args: { "p_amount": number,"p_business_id": string,"p_client_ref": string,"p_period": Database["public"]['Enums']["billing_period"],"p_plan": Database["public"]['Enums']["subscription_plan"],"p_reference": string }; Returns: Json
                           },
"bazaros_admin_set_subscription":
{ Args: { "p_business_id": string,"p_plan": Database["public"]['Enums']["subscription_plan"],"p_reason": string,"p_status": Database["public"]['Enums']["subscription_status"],"p_until": string }; Returns: undefined
                           },
"bazaros_invite_member":
{ Args: { "p_business_id": string,"p_email": string,"p_role": Database["public"]['Enums']["member_role"] }; Returns: string
                           },
"bazaros_is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"bazaros_is_locked":
{ Args: { "p_business_id": string }; Returns: boolean
                           },
"bazaros_plan_access":
{ Args: Record<PropertyKey, never>; Returns: {
              "business_id": string,"ended_at": string,"locked": boolean,"locks_at": string,"reason": string
            }[]
                           },
"bazaros_remove_member":
{ Args: { "p_business_id": string,"p_id": string }; Returns: undefined
                           },
"bazaros_set_member_role":
{ Args: { "p_business_id": string,"p_id": string,"p_role": Database["public"]['Enums']["member_role"] }; Returns: undefined
                           },
"bazaros_team":
{ Args: { "p_business_id": string }; Returns: {
              "email": string,"id": string,"is_self": boolean,"pending": boolean,"role": Database["public"]['Enums']["member_role"]
            }[]
                           },
"close_register_session":
{ Args: { "p_counted_cash": number,"p_note"?: string,"p_register_session_id": string }; Returns: Json
                           },
"collect_customer_due":
{ Args: { "p_account_id": string,"p_amount": number,"p_business_id": string,"p_client_ref"?: string,"p_collected_at"?: string,"p_contact_id": string,"p_invoice_id"?: string,"p_memo"?: string,"p_sale_id"?: string }; Returns: Json
                           },
"complete_subscription_payment":
{ Args: { "p_amount": number,"p_currency"?: string,"p_payload"?: Json,"p_payment_id": string,"p_provider_trx_id": string }; Returns: Json
                           },
"create_business_workspace":
{ Args: { "p_business_type": Database["public"]['Enums']["business_type"],"p_default_locale"?: string,"p_name": string,"p_name_bn"?: string,"p_phone"?: string }; Returns: Json
                           },
"create_invoice":
{ Args: { "p_branch_id"?: string,"p_business_id": string,"p_client_ref"?: string,"p_contact_id": string,"p_discount_total"?: number,"p_due_date"?: string,"p_issue_date"?: string,"p_items": Json,"p_notes"?: string,"p_tax_total"?: number,"p_terms"?: string }; Returns: Json
                           },
"create_pos_sale":
{ Args: { "p_amount_tendered"?: number,"p_branch_id"?: string,"p_business_id": string,"p_client_sale_id": string,"p_cod"?: Json,"p_contact_id"?: string,"p_delivery_charge"?: number,"p_discount_total"?: number,"p_items": Json,"p_notes"?: string,"p_payments": Json,"p_receipt_no"?: string,"p_register_session_id"?: string,"p_sold_at"?: string }; Returns: Json
                           },
"create_product":
{ Args: { "p_business_id": string,"p_category_id"?: string,"p_client_ref"?: string,"p_description"?: string,"p_name": string,"p_name_bn"?: string,"p_track_stock"?: boolean,"p_unit"?: string,"p_variants": Json }; Returns: Json
                           },
"fail_subscription_payment":
{ Args: { "p_canceled"?: boolean,"p_payload"?: Json,"p_payment_id": string,"p_reason": string }; Returns: Json
                           },
"get_billing_plans":
{ Args: Record<PropertyKey, never>; Returns: {
              "monthly_price": number,"plan": Database["public"]['Enums']["subscription_plan"],"yearly_price": number
            }[]
                           },
"has_business_role":
{ Args: { "p_business_id": string,"p_roles": (Database["public"]['Enums']["member_role"])[] }; Returns: boolean
                           },
"is_business_member":
{ Args: { "p_business_id": string }; Returns: boolean
                           },
"open_register_session":
{ Args: { "p_account_id": string,"p_branch_id"?: string,"p_business_id": string,"p_opening_float": number }; Returns: Json
                           },
"purge_business":
{ Args: { "p_business_id": string }; Returns: undefined
                           },
"record_cash_adjustment":
{ Args: { "p_account_id": string,"p_amount": number,"p_business_id": string,"p_client_ref"?: string,"p_entry_type": Database["public"]['Enums']["ledger_entry_type"],"p_memo": string,"p_occurred_at"?: string }; Returns: Json
                           },
"record_expense":
{ Args: { "p_account_id": string,"p_amount": number,"p_branch_id"?: string,"p_business_id": string,"p_category_id": string,"p_client_ref"?: string,"p_contact_id"?: string,"p_description"?: string,"p_expense_date"?: string,"p_receipt_url"?: string }; Returns: Json
                           },
"record_stock_adjustment":
{ Args: { "p_branch_id"?: string,"p_business_id": string,"p_client_ref"?: string,"p_contact_id"?: string,"p_movement_type"?: Database["public"]['Enums']["stock_movement_type"],"p_occurred_at"?: string,"p_quantity": number,"p_reason"?: string,"p_unit_cost"?: number,"p_variant_id": string }; Returns: Json
                           },
"record_supplier_payment":
{ Args: { "p_account_id": string,"p_amount": number,"p_business_id": string,"p_client_ref"?: string,"p_contact_id": string,"p_memo"?: string,"p_paid_at"?: string }; Returns: Json
                           },
"set_business_type":
{ Args: { "p_business_id": string,"p_business_type": Database["public"]['Enums']["business_type"] }; Returns: undefined
                           },
"settle_cod_shipment":
{ Args: { "p_account_id": string,"p_amount_received": number,"p_cod_shipment_id": string,"p_courier_fee"?: number,"p_settled_at"?: string }; Returns: Json
                           },
"start_subscription_payment":
{ Args: { "p_business_id": string,"p_period": Database["public"]['Enums']["billing_period"],"p_plan": Database["public"]['Enums']["subscription_plan"],"p_provider": Database["public"]['Enums']["billing_provider"] }; Returns: Json
                           },
"transfer_between_accounts":
{ Args: { "p_amount": number,"p_business_id": string,"p_client_ref"?: string,"p_from_account_id": string,"p_memo"?: string,"p_occurred_at"?: string,"p_to_account_id": string }; Returns: Json
                           },
"void_expense":
{ Args: { "p_expense_id": string,"p_reason": string }; Returns: Json
                           },
"void_invoice":
{ Args: { "p_invoice_id": string,"p_reason": string }; Returns: Json
                           },
"void_pos_sale":
{ Args: { "p_reason": string,"p_sale_id": string }; Returns: Json
                           }
          }
          Enums: {
            "account_type": "cash_drawer"|"bkash"|"nagad"|"bank","billing_period": "monthly"|"yearly","billing_provider": "bkash"|"sslcommerz"|"manual"|"rupantorpay","business_type": "retail"|"service","cod_status": "pending"|"dispatched"|"delivered"|"returned"|"settled","contact_type": "customer"|"supplier","delivery_zone": "inside_dhaka"|"outside_dhaka","expense_status": "recorded"|"voided","invoice_status": "draft"|"issued"|"void","ledger_entry_type": "opening_balance"|"sale"|"sale_void"|"due_collection"|"expense"|"supplier_payment"|"transfer_out"|"transfer_in"|"cod_settlement"|"register_variance"|"owner_capital"|"owner_drawing"|"adjustment"|"expense_void","member_role": "owner"|"manager"|"cashier"|"accountant","payment_method": "cash"|"bkash"|"nagad"|"bank"|"due","register_status": "open"|"closed","sale_status": "completed"|"voided","stock_movement_type": "opening"|"purchase"|"sale"|"sale_return"|"sale_void"|"purchase_return"|"damage"|"adjustment"|"invoice_sale","subscription_payment_status": "pending"|"paid"|"failed"|"canceled","subscription_plan": "free"|"starter"|"growth"|"pro","subscription_status": "trialing"|"active"|"past_due"|"canceled"|"expired"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "account_type": ["cash_drawer", "bkash", "nagad", "bank"],"billing_period": ["monthly", "yearly"],"billing_provider": ["bkash", "sslcommerz", "manual", "rupantorpay"],"business_type": ["retail", "service"],"cod_status": ["pending", "dispatched", "delivered", "returned", "settled"],"contact_type": ["customer", "supplier"],"delivery_zone": ["inside_dhaka", "outside_dhaka"],"expense_status": ["recorded", "voided"],"invoice_status": ["draft", "issued", "void"],"ledger_entry_type": ["opening_balance", "sale", "sale_void", "due_collection", "expense", "supplier_payment", "transfer_out", "transfer_in", "cod_settlement", "register_variance", "owner_capital", "owner_drawing", "adjustment", "expense_void"],"member_role": ["owner", "manager", "cashier", "accountant"],"payment_method": ["cash", "bkash", "nagad", "bank", "due"],"register_status": ["open", "closed"],"sale_status": ["completed", "voided"],"stock_movement_type": ["opening", "purchase", "sale", "sale_return", "sale_void", "purchase_return", "damage", "adjustment", "invoice_sale"],"subscription_payment_status": ["pending", "paid", "failed", "canceled"],"subscription_plan": ["free", "starter", "growth", "pro"],"subscription_status": ["trialing", "active", "past_due", "canceled", "expired"]
          }
        }
} as const
