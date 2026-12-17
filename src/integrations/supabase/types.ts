export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string
          created_at: string
          details: Json | null
          entity: string
          entity_id: string | null
          id: string
          location_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          details?: Json | null
          entity: string
          entity_id?: string | null
          id?: string
          location_id?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          details?: Json | null
          entity?: string
          entity_id?: string | null
          id?: string
          location_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      batteries: {
        Row: {
          created_at: string
          id: string
          location_id: string | null
          notes: string | null
          number: string
          status: string
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          location_id?: string | null
          notes?: string | null
          number: string
          status?: string
          type?: string
        }
        Update: {
          created_at?: string
          id?: string
          location_id?: string | null
          notes?: string | null
          number?: string
          status?: string
          type?: string
        }
        Relationships: []
      }
      battery_types: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      bike_swaps: {
        Row: {
          created_at: string
          created_by: string | null
          from_bike_id: string | null
          id: string
          location_id: string | null
          rental_id: string
          to_bike_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          from_bike_id?: string | null
          id?: string
          location_id?: string | null
          rental_id: string
          to_bike_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          from_bike_id?: string | null
          id?: string
          location_id?: string | null
          rental_id?: string
          to_bike_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bike_swaps_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bike_swaps_rental_id_fkey"
            columns: ["rental_id"]
            isOneToOne: false
            referencedRelation: "rentals"
            referencedColumns: ["id"]
          },
        ]
      }
      bikes: {
        Row: {
          battery_count: number
          color: string | null
          created_at: string
          deleted_at: string | null
          estimated_value: number
          frame_number: string | null
          id: string
          image_url: string | null
          iot_module: string | null
          location_id: string | null
          model: string
          motor_number: string | null
          notes: string | null
          price_month_1: number
          price_week_1: number
          price_week_2: number
          repair_note: string | null
          serial_number: string | null
          status: Database["public"]["Enums"]["bike_status"]
        }
        ComputedFields: never
        Insert: {
          battery_count?: number
          color?: string | null
          created_at?: string
          deleted_at?: string | null
          estimated_value?: number
          frame_number?: string | null
          id?: string
          image_url?: string | null
          iot_module?: string | null
          location_id?: string | null
          model: string
          motor_number?: string | null
          notes?: string | null
          price_month_1?: number
          price_week_1?: number
          price_week_2?: number
          repair_note?: string | null
          serial_number?: string | null
          status?: Database["public"]["Enums"]["bike_status"]
        }
        Update: {
          battery_count?: number
          color?: string | null
          created_at?: string
          deleted_at?: string | null
          estimated_value?: number
          frame_number?: string | null
          id?: string
          image_url?: string | null
          iot_module?: string | null
          location_id?: string | null
          model?: string
          motor_number?: string | null
          notes?: string | null
          price_month_1?: number
          price_week_1?: number
          price_week_2?: number
          repair_note?: string | null
          serial_number?: string | null
          status?: Database["public"]["Enums"]["bike_status"]
        }
        Relationships: [
          {
            foreignKeyName: "bikes_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: {
          bike_id: string
          created_at: string
          end_date: string
          id: string
          paid_at: string | null
          period: Database["public"]["Enums"]["rental_period"]
          start_date: string
          status: Database["public"]["Enums"]["booking_status"]
          total: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bike_id: string
          created_at?: string
          end_date: string
          id?: string
          paid_at?: string | null
          period: Database["public"]["Enums"]["rental_period"]
          start_date?: string
          status?: Database["public"]["Enums"]["booking_status"]
          total?: number
          user_id: string
        }
        Update: {
          bike_id?: string
          created_at?: string
          end_date?: string
          id?: string
          paid_at?: string | null
          period?: Database["public"]["Enums"]["rental_period"]
          start_date?: string
          status?: Database["public"]["Enums"]["booking_status"]
          total?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bookings_bike_id_fkey"
            columns: ["bike_id"]
            isOneToOne: false
            referencedRelation: "bikes"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_notes: {
        Row: {
          created_at: string
          created_by: string | null
          done: boolean
          id: string
          location_id: string | null
          note_date: string
          text: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          done?: boolean
          id?: string
          location_id?: string | null
          note_date: string
          text: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          done?: boolean
          id?: string
          location_id?: string | null
          note_date?: string
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_notes_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_movements: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          id: string
          kind: string
          location_id: string
          note: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          location_id: string
          note?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          location_id?: string
          note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cash_movements_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      cities: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      contract_templates: {
        Row: {
          contract_overrides: NonNullable<Json>
          created_at: string
          extra_contract: NonNullable<Json>
          extra_handover: NonNullable<Json>
          handover_overrides: NonNullable<Json>
          id: string
          intro_contract: string | null
          intro_handover: string | null
          lessor: NonNullable<Json>
          location_id: string
          return_overrides: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contract_overrides?: NonNullable<Json>
          created_at?: string
          extra_contract?: NonNullable<Json>
          extra_handover?: NonNullable<Json>
          handover_overrides?: NonNullable<Json>
          id?: string
          intro_contract?: string | null
          intro_handover?: string | null
          lessor?: NonNullable<Json>
          location_id: string
          return_overrides?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          contract_overrides?: NonNullable<Json>
          created_at?: string
          extra_contract?: NonNullable<Json>
          extra_handover?: NonNullable<Json>
          handover_overrides?: NonNullable<Json>
          id?: string
          intro_contract?: string | null
          intro_handover?: string | null
          lessor?: NonNullable<Json>
          location_id?: string
          return_overrides?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_templates_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: true
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      cron_tokens: {
        Row: {
          created_at: string
          name: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          name: string
          token: string
        }
        Update: {
          created_at?: string
          name?: string
          token?: string
        }
        Relationships: []
      }
      customers: {
        Row: {
          actual_address: string | null
          additional_phone: string | null
          additional_phone_owner: string | null
          birth_date: string | null
          city_id: string | null
          contact_channel: string | null
          contact_login: string | null
          created_at: string
          extra_phones: NonNullable<Json>
          full_name: string
          id: string
          lead_source: string | null
          notes: string | null
          passport_issued_by: string | null
          passport_issued_date: string | null
          passport_series_number: string | null
          passport_type: string | null
          phone: string | null
          registration_address: string | null
          work_address: string | null
        }
        ComputedFields: never
        Insert: {
          actual_address?: string | null
          additional_phone?: string | null
          additional_phone_owner?: string | null
          birth_date?: string | null
          city_id?: string | null
          contact_channel?: string | null
          contact_login?: string | null
          created_at?: string
          extra_phones?: NonNullable<Json>
          full_name: string
          id?: string
          lead_source?: string | null
          notes?: string | null
          passport_issued_by?: string | null
          passport_issued_date?: string | null
          passport_series_number?: string | null
          passport_type?: string | null
          phone?: string | null
          registration_address?: string | null
          work_address?: string | null
        }
        Update: {
          actual_address?: string | null
          additional_phone?: string | null
          additional_phone_owner?: string | null
          birth_date?: string | null
          city_id?: string | null
          contact_channel?: string | null
          contact_login?: string | null
          created_at?: string
          extra_phones?: NonNullable<Json>
          full_name?: string
          id?: string
          lead_source?: string | null
          notes?: string | null
          passport_issued_by?: string | null
          passport_issued_date?: string | null
          passport_series_number?: string | null
          passport_type?: string | null
          phone?: string | null
          registration_address?: string | null
          work_address?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customers_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_shifts: {
        Row: {
          absent: boolean
          created_at: string
          created_by: string
          employee_id: string
          end_time: string
          id: string
          location_id: string
          note: string
          shift_date: string
          start_time: string
        }
        ComputedFields: never
        Insert: {
          absent?: boolean
          created_at?: string
          created_by?: string
          employee_id: string
          end_time: string
          id?: string
          location_id: string
          note?: string
          shift_date: string
          start_time: string
        }
        Update: {
          absent?: boolean
          created_at?: string
          created_by?: string
          employee_id?: string
          end_time?: string
          id?: string
          location_id?: string
          note?: string
          shift_date?: string
          start_time?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_shifts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_shifts_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          category: string | null
          created_at: string
          created_by: string | null
          id: string
          location_id: string | null
          note: string | null
          spent_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          category?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          location_id?: string | null
          note?: string | null
          spent_at?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          category?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          location_id?: string | null
          note?: string | null
          spent_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          address: string | null
          city_id: string
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city_id: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          address?: string | null
          city_id?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "locations_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
        ]
      }
      product_receipts: {
        Row: {
          cost: number | null
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          product_id: string
          qty: number
        }
        ComputedFields: never
        Insert: {
          cost?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          product_id: string
          qty: number
        }
        Update: {
          cost?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          product_id?: string
          qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_receipts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_sales: {
        Row: {
          created_at: string
          id: string
          payment_source: string | null
          payment_splits: NonNullable<Json>
          product_id: string
          quantity: number
          sold_by: string | null
          total: number
          unit_cost: number | null
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          payment_source?: string | null
          payment_splits?: NonNullable<Json>
          product_id: string
          quantity: number
          sold_by?: string | null
          total: number
          unit_cost?: number | null
          unit_price: number
        }
        Update: {
          created_at?: string
          id?: string
          payment_source?: string | null
          payment_splits?: NonNullable<Json>
          product_id?: string
          quantity?: number
          sold_by?: string | null
          total?: number
          unit_cost?: number | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_sales_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_writeoffs: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          product_id: string
          qty: number
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          product_id: string
          qty: number
          reason?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          product_id?: string
          qty?: number
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_writeoffs_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          cost: number
          created_at: string
          deleted_at: string | null
          id: string
          image_url: string | null
          images: NonNullable<Json>
          location_id: string | null
          name: string
          price: number
          sku: string | null
          sort_order: number
          stock: number
        }
        ComputedFields: never
        Insert: {
          cost?: number
          created_at?: string
          deleted_at?: string | null
          id?: string
          image_url?: string | null
          images?: NonNullable<Json>
          location_id?: string | null
          name: string
          price?: number
          sku?: string | null
          sort_order?: number
          stock?: number
        }
        Update: {
          cost?: number
          created_at?: string
          deleted_at?: string | null
          id?: string
          image_url?: string | null
          images?: NonNullable<Json>
          location_id?: string | null
          name?: string
          price?: number
          sku?: string | null
          sort_order?: number
          stock?: number
        }
        Relationships: [
          {
            foreignKeyName: "products_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          balance: number
          created_at: string
          full_name: string | null
          id: string
          master_percent: number
        }
        ComputedFields: never
        Insert: {
          balance?: number
          created_at?: string
          full_name?: string | null
          id: string
          master_percent?: number
        }
        Update: {
          balance?: number
          created_at?: string
          full_name?: string | null
          id?: string
          master_percent?: number
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          bucket: string
          count: number
          updated_at: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          count?: number
          updated_at?: string
          window_start: string
        }
        Update: {
          bucket?: string
          count?: number
          updated_at?: string
          window_start?: string
        }
        Relationships: []
      }
      rental_extensions: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          days: number
          id: string
          location_id: string | null
          payment_source: string | null
          payment_splits: NonNullable<Json>
          rental_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          created_by?: string | null
          days?: number
          id?: string
          location_id?: string | null
          payment_source?: string | null
          payment_splits?: NonNullable<Json>
          rental_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          days?: number
          id?: string
          location_id?: string | null
          payment_source?: string | null
          payment_splits?: NonNullable<Json>
          rental_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rental_extensions_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rental_extensions_rental_id_fkey"
            columns: ["rental_id"]
            isOneToOne: false
            referencedRelation: "rentals"
            referencedColumns: ["id"]
          },
        ]
      }
      rentals: {
        Row: {
          amount_paid: number
          archived: boolean
          battery_ids: string[]
          bike_id: string
          contract_number: string | null
          created_at: string
          created_by: string | null
          customer_id: string | null
          damage_charge: number
          damage_payment_source: string | null
          damage_payment_splits: NonNullable<Json>
          deposit: number
          deposit_returned: number
          document_overrides: NonNullable<Json>
          documents: NonNullable<Json>
          end_date: string
          id: string
          notes: string | null
          other_charge: number
          payment_source: string | null
          payment_splits: NonNullable<Json>
          period: Database["public"]["Enums"]["rental_period"]
          returned_at: string | null
          start_date: string
          status: Database["public"]["Enums"]["rental_status"]
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_paid?: number
          archived?: boolean
          battery_ids?: string[]
          bike_id: string
          contract_number?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          damage_charge?: number
          damage_payment_source?: string | null
          damage_payment_splits?: NonNullable<Json>
          deposit?: number
          deposit_returned?: number
          document_overrides?: NonNullable<Json>
          documents?: NonNullable<Json>
          end_date: string
          id?: string
          notes?: string | null
          other_charge?: number
          payment_source?: string | null
          payment_splits?: NonNullable<Json>
          period: Database["public"]["Enums"]["rental_period"]
          returned_at?: string | null
          start_date?: string
          status?: Database["public"]["Enums"]["rental_status"]
          user_id?: string | null
        }
        Update: {
          amount_paid?: number
          archived?: boolean
          battery_ids?: string[]
          bike_id?: string
          contract_number?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          damage_charge?: number
          damage_payment_source?: string | null
          damage_payment_splits?: NonNullable<Json>
          deposit?: number
          deposit_returned?: number
          document_overrides?: NonNullable<Json>
          documents?: NonNullable<Json>
          end_date?: string
          id?: string
          notes?: string | null
          other_charge?: number
          payment_source?: string | null
          payment_splits?: NonNullable<Json>
          period?: Database["public"]["Enums"]["rental_period"]
          returned_at?: string | null
          start_date?: string
          status?: Database["public"]["Enums"]["rental_status"]
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rentals_bike_id_fkey"
            columns: ["bike_id"]
            isOneToOne: false
            referencedRelation: "bikes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rentals_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      repair_parts: {
        Row: {
          created_at: string
          id: string
          product_id: string
          qty: number
          repair_id: string
          unit_cost: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          product_id: string
          qty: number
          repair_id: string
          unit_cost?: number
          unit_price?: number
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string
          qty?: number
          repair_id?: string
          unit_cost?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "repair_parts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repair_parts_repair_id_fkey"
            columns: ["repair_id"]
            isOneToOne: false
            referencedRelation: "repairs"
            referencedColumns: ["id"]
          },
        ]
      }
      repairs: {
        Row: {
          bike_id: string | null
          bike_label: string | null
          completed_at: string | null
          created_at: string
          customer_id: string | null
          customer_phone: string | null
          debt_paid_at: string | null
          description: string
          discount: number
          id: string
          is_debt: boolean
          labor_cost: number
          location_id: string | null
          master_id: string | null
          master_locked: boolean
          master_note: string | null
          paid_out_at: string | null
          parts_cost: number
          parts_qty: number
          payment_source: string | null
          payment_splits: NonNullable<Json>
          product_id: string | null
          repair_number: string | null
          status: Database["public"]["Enums"]["repair_status"]
          total_override: number | null
        }
        ComputedFields: never
        Insert: {
          bike_id?: string | null
          bike_label?: string | null
          completed_at?: string | null
          created_at?: string
          customer_id?: string | null
          customer_phone?: string | null
          debt_paid_at?: string | null
          description: string
          discount?: number
          id?: string
          is_debt?: boolean
          labor_cost?: number
          location_id?: string | null
          master_id?: string | null
          master_locked?: boolean
          master_note?: string | null
          paid_out_at?: string | null
          parts_cost?: number
          parts_qty?: number
          payment_source?: string | null
          payment_splits?: NonNullable<Json>
          product_id?: string | null
          repair_number?: string | null
          status?: Database["public"]["Enums"]["repair_status"]
          total_override?: number | null
        }
        Update: {
          bike_id?: string | null
          bike_label?: string | null
          completed_at?: string | null
          created_at?: string
          customer_id?: string | null
          customer_phone?: string | null
          debt_paid_at?: string | null
          description?: string
          discount?: number
          id?: string
          is_debt?: boolean
          labor_cost?: number
          location_id?: string | null
          master_id?: string | null
          master_locked?: boolean
          master_note?: string | null
          paid_out_at?: string | null
          parts_cost?: number
          parts_qty?: number
          payment_source?: string | null
          payment_splits?: NonNullable<Json>
          product_id?: string | null
          repair_number?: string | null
          status?: Database["public"]["Enums"]["repair_status"]
          total_override?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "repairs_bike_id_fkey"
            columns: ["bike_id"]
            isOneToOne: false
            referencedRelation: "bikes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repairs_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repairs_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repairs_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_bike_sales: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          quantity: number
          sale_bike_id: string
          total: number
          unit_cost: number | null
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          quantity: number
          sale_bike_id: string
          total?: number
          unit_cost?: number | null
          unit_price?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          quantity?: number
          sale_bike_id?: string
          total?: number
          unit_cost?: number | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_bike_sales_sale_bike_id_fkey"
            columns: ["sale_bike_id"]
            isOneToOne: false
            referencedRelation: "sale_bikes"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_bikes: {
        Row: {
          cost: number
          created_at: string
          id: string
          image_url: string | null
          images: NonNullable<Json>
          location_id: string | null
          name: string
          price: number
          sku: string | null
          sort_order: number
          stock: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cost?: number
          created_at?: string
          id?: string
          image_url?: string | null
          images?: NonNullable<Json>
          location_id?: string | null
          name: string
          price?: number
          sku?: string | null
          sort_order?: number
          stock?: number
          updated_at?: string
        }
        Update: {
          cost?: number
          created_at?: string
          id?: string
          image_url?: string | null
          images?: NonNullable<Json>
          location_id?: string | null
          name?: string
          price?: number
          sku?: string | null
          sort_order?: number
          stock?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_bikes_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_contracts: {
        Row: {
          amount: number
          buyer_name: string
          created_at: string
          created_by: string | null
          data: NonNullable<Json>
          id: string
          location_id: string | null
          number: string | null
          sale_bike_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          buyer_name: string
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          id?: string
          location_id?: string | null
          number?: string | null
          sale_bike_id?: string | null
        }
        Update: {
          amount?: number
          buyer_name?: string
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          id?: string
          location_id?: string | null
          number?: string | null
          sale_bike_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sale_contracts_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_contracts_sale_bike_id_fkey"
            columns: ["sale_bike_id"]
            isOneToOne: false
            referencedRelation: "sale_bikes"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_reports: {
        Row: {
          cash_balance: number
          created_at: string
          created_by: string | null
          data: NonNullable<Json>
          id: string
          location_id: string
          report_date: string
          revenue: number
        }
        ComputedFields: never
        Insert: {
          cash_balance?: number
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          id?: string
          location_id: string
          report_date: string
          revenue?: number
        }
        Update: {
          cash_balance?: number
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          id?: string
          location_id?: string
          report_date?: string
          revenue?: number
        }
        Relationships: [
          {
            foreignKeyName: "shift_reports_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      starline_session: {
        Row: {
          id: number
          slnet: string | null
          updated_at: string
          user_id: string | null
          user_token: string | null
        }
        ComputedFields: never
        Insert: {
          id?: number
          slnet?: string | null
          updated_at?: string
          user_id?: string | null
          user_token?: string | null
        }
        Update: {
          id?: number
          slnet?: string | null
          updated_at?: string
          user_id?: string | null
          user_token?: string | null
        }
        Relationships: []
      }
      user_locations: {
        Row: {
          created_at: string
          id: string
          location_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          location_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          location_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_locations_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      bike_profit: {
        Args: { _bike_id: string }
        Returns: {
          profit: number
          rentals_total: number
          repairs_total: number
        }[]
      }
      claim_repair: { Args: { _repair_id: string }; Returns: undefined }
      consume_rate_limit: {
        Args: { _bucket: string; _max: number; _window_seconds: number }
        Returns: boolean
      }
      get_available_bikes: {
        Args: { _location_ids: string[] }
        Returns: {
          color: string
          id: string
          image_url: string
          location_id: string
          model: string
          price_month_1: number
          price_week_1: number
          price_week_2: number
          serial_number: string
          status: Database["public"]["Enums"]["bike_status"]
        }[]
      }
      get_location_masters: {
        Args: { _location_id: string }
        Returns: {
          full_name: string
          id: string
        }[]
      }
      get_masters: {
        Args: Record<PropertyKey, never>
        Returns: {
          full_name: string
          id: string
        }[]
      }
      get_schedule_staff: {
        Args: { _location_id: string }
        Returns: {
          full_name: string
          id: string
          role_label: string
        }[]
      }
      get_unassigned_repairs: {
        Args: Record<PropertyKey, never>
        Returns: {
          bike_id: string
          bike_label: string
          completed_at: string
          created_at: string
          customer_id: string
          description: string
          discount: number
          id: string
          labor_cost: number
          location_id: string
          master_note: string
          parts_cost: number
          parts_qty: number
          payment_source: string
          product_id: string
          status: Database["public"]["Enums"]["repair_status"]
          total_override: number
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_boss: { Args: { _user_id: string }; Returns: boolean }
      is_staff: { Args: { _user_id: string }; Returns: boolean }
      owner_manages_user: {
        Args: { _owner: string; _target: string }
        Returns: boolean
      }
      prune_rate_limits: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      release_repair: { Args: { _repair_id: string }; Returns: undefined }
      revert_audit: { Args: { p_log_id: string }; Returns: undefined }
      revert_audit_as: {
        Args: { p_actor: string; p_log_id: string }
        Returns: undefined
      }
      swap_rental_bike: {
        Args: { _new_bike_id: string; _rental_id: string }
        Returns: {
          from_bike_id: string
          swapped_at: string
          to_bike_id: string
        }[]
      }
      user_has_location: {
        Args: { _location_id: string; _user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "owner" | "manager" | "repair_master" | "boss"
      bike_status: "available" | "rented" | "maintenance" | "retired"
      booking_status: "pending" | "paid" | "cancelled" | "confirmed"
      rental_period: "week_1" | "week_2" | "month_1"
      rental_status: "pending" | "active" | "returned" | "overdue"
      repair_status: "in_progress" | "completed" | "paid_out"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["owner", "manager", "repair_master", "boss"],
      bike_status: ["available", "rented", "maintenance", "retired"],
      booking_status: ["pending", "paid", "cancelled", "confirmed"],
      rental_period: ["week_1", "week_2", "month_1"],
      rental_status: ["pending", "active", "returned", "overdue"],
      repair_status: ["in_progress", "completed", "paid_out"],
    },
  },
} as const
