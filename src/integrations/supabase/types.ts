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
      accounts: {
        Row: {
          account_type: string
          code: string
          created_at: string
          id: string
          is_fixed: boolean | null
          name: string
          updated_at: string
          user_id: string
        }
        Insert: {
          account_type: string
          code: string
          created_at?: string
          id?: string
          is_fixed?: boolean | null
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          account_type?: string
          code?: string
          created_at?: string
          id?: string
          is_fixed?: boolean | null
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_usage: {
        Row: {
          call_count: number
          id: string
          period_month: string
          persona: string
          soft_limit: number
          tokens_in: number
          tokens_out: number
          updated_at: string
          user_id: string
        }
        Insert: {
          call_count?: number
          id?: string
          period_month: string
          persona?: string
          soft_limit?: number
          tokens_in?: number
          tokens_out?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          call_count?: number
          id?: string
          period_month?: string
          persona?: string
          soft_limit?: number
          tokens_in?: number
          tokens_out?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      alerts: {
        Row: {
          auto_created_decision_id: string | null
          branch_id: string | null
          category: string
          created_at: string
          dataset_id: string | null
          dedup_key: string
          deleted_at: string | null
          id: string
          locale_context: string
          message: string
          metric_value: number | null
          persona: string
          rule_id: string | null
          severity: string
          status: string
          suggested_action: string | null
          suggested_decision_id: string | null
          suggested_delta: Json | null
          threshold: number | null
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          auto_created_decision_id?: string | null
          branch_id?: string | null
          category: string
          created_at?: string
          dataset_id?: string | null
          dedup_key: string
          deleted_at?: string | null
          id?: string
          locale_context?: string
          message: string
          metric_value?: number | null
          persona: string
          rule_id?: string | null
          severity?: string
          status?: string
          suggested_action?: string | null
          suggested_decision_id?: string | null
          suggested_delta?: Json | null
          threshold?: number | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auto_created_decision_id?: string | null
          branch_id?: string | null
          category?: string
          created_at?: string
          dataset_id?: string | null
          dedup_key?: string
          deleted_at?: string | null
          id?: string
          locale_context?: string
          message?: string
          metric_value?: number | null
          persona?: string
          rule_id?: string | null
          severity?: string
          status?: string
          suggested_action?: string | null
          suggested_decision_id?: string | null
          suggested_delta?: Json | null
          threshold?: number | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alerts_auto_created_decision_id_fkey"
            columns: ["auto_created_decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alerts_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alerts_dataset_id_fkey"
            columns: ["dataset_id"]
            isOneToOne: false
            referencedRelation: "datasets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alerts_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "financial_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alerts_suggested_decision_id_fkey"
            columns: ["suggested_decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
        ]
      }
      analysis_sessions: {
        Row: {
          baseline_session_id: string | null
          created_at: string
          date_range_end: string | null
          date_range_start: string | null
          id: string
          mode: string
          name: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          baseline_session_id?: string | null
          created_at?: string
          date_range_end?: string | null
          date_range_start?: string | null
          id?: string
          mode?: string
          name: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          baseline_session_id?: string | null
          created_at?: string
          date_range_end?: string | null
          date_range_start?: string | null
          id?: string
          mode?: string
          name?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "analysis_sessions_baseline_session_id_fkey"
            columns: ["baseline_session_id"]
            isOneToOne: false
            referencedRelation: "analysis_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      anonymous_metrics: {
        Row: {
          created_at: string
          id: string
          kpis: Json
          segment: string
        }
        Insert: {
          created_at?: string
          id?: string
          kpis: Json
          segment?: string
        }
        Update: {
          created_at?: string
          id?: string
          kpis?: Json
          segment?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          action_type: string | null
          created_at: string
          decision_id: string | null
          entity_id: string | null
          entity_type: string | null
          error_message: string | null
          id: string
          input_snapshot: Json | null
          ip_address: string | null
          logic_applied: string | null
          metadata: Json | null
          new_value: Json | null
          old_value: Json | null
          output_recommendation: Json | null
          phase: string | null
          success: boolean
          user_id: string | null
        }
        Insert: {
          action: string
          action_type?: string | null
          created_at?: string
          decision_id?: string | null
          entity_id?: string | null
          entity_type?: string | null
          error_message?: string | null
          id?: string
          input_snapshot?: Json | null
          ip_address?: string | null
          logic_applied?: string | null
          metadata?: Json | null
          new_value?: Json | null
          old_value?: Json | null
          output_recommendation?: Json | null
          phase?: string | null
          success?: boolean
          user_id?: string | null
        }
        Update: {
          action?: string
          action_type?: string | null
          created_at?: string
          decision_id?: string | null
          entity_id?: string | null
          entity_type?: string | null
          error_message?: string | null
          id?: string
          input_snapshot?: Json | null
          ip_address?: string | null
          logic_applied?: string | null
          metadata?: Json | null
          new_value?: Json | null
          old_value?: Json | null
          output_recommendation?: Json | null
          phase?: string | null
          success?: boolean
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          created_at: string
          id: string
          name: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      business_journal: {
        Row: {
          created_at: string
          deleted_at: string | null
          description: string | null
          entry_type: string
          id: string
          locale_context: string
          payload: Json | null
          related_alert_id: string | null
          related_dataset_id: string | null
          title: string
          user_id: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          entry_type: string
          id?: string
          locale_context?: string
          payload?: Json | null
          related_alert_id?: string | null
          related_dataset_id?: string | null
          title: string
          user_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          entry_type?: string
          id?: string
          locale_context?: string
          payload?: Json | null
          related_alert_id?: string | null
          related_dataset_id?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_journal_related_alert_id_fkey"
            columns: ["related_alert_id"]
            isOneToOne: false
            referencedRelation: "alerts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "business_journal_related_dataset_id_fkey"
            columns: ["related_dataset_id"]
            isOneToOne: false
            referencedRelation: "datasets"
            referencedColumns: ["id"]
          },
        ]
      }
      cogs_estimates: {
        Row: {
          cogs_ratio: number
          confidence: number
          created_at: string
          id: string
          method: string
          notes: string | null
          scope: string
          scope_value: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          cogs_ratio: number
          confidence?: number
          created_at?: string
          id?: string
          method: string
          notes?: string | null
          scope: string
          scope_value?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          cogs_ratio?: number
          confidence?: number
          created_at?: string
          id?: string
          method?: string
          notes?: string | null
          scope?: string
          scope_value?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      data_lineage: {
        Row: {
          column_mapping: Json
          data_type: string | null
          dataset_id: string | null
          id: string
          ingested_at: string
          metric_keys: string[]
          notes: string | null
          row_count: number
          source_file: string | null
          source_system: string
          user_id: string
        }
        Insert: {
          column_mapping?: Json
          data_type?: string | null
          dataset_id?: string | null
          id?: string
          ingested_at?: string
          metric_keys?: string[]
          notes?: string | null
          row_count?: number
          source_file?: string | null
          source_system?: string
          user_id: string
        }
        Update: {
          column_mapping?: Json
          data_type?: string | null
          dataset_id?: string | null
          id?: string
          ingested_at?: string
          metric_keys?: string[]
          notes?: string | null
          row_count?: number
          source_file?: string | null
          source_system?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "data_lineage_dataset_id_fkey"
            columns: ["dataset_id"]
            isOneToOne: false
            referencedRelation: "datasets"
            referencedColumns: ["id"]
          },
        ]
      }
      datasets: {
        Row: {
          analysis_session_id: string | null
          anomalies: Json | null
          branch_id: string | null
          created_at: string
          deleted_at: string | null
          id: string
          last_increment: Json | null
          name: string
          parsed_data: Json | null
          row_count: number | null
          row_hashes: Json
          source_priority: number
          source_system: string
          source_type: string
          summary: Json | null
          user_id: string
        }
        Insert: {
          analysis_session_id?: string | null
          anomalies?: Json | null
          branch_id?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          last_increment?: Json | null
          name: string
          parsed_data?: Json | null
          row_count?: number | null
          row_hashes?: Json
          source_priority?: number
          source_system?: string
          source_type: string
          summary?: Json | null
          user_id: string
        }
        Update: {
          analysis_session_id?: string | null
          anomalies?: Json | null
          branch_id?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          last_increment?: Json | null
          name?: string
          parsed_data?: Json | null
          row_count?: number | null
          row_hashes?: Json
          source_priority?: number
          source_system?: string
          source_type?: string
          summary?: Json | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "datasets_analysis_session_id_fkey"
            columns: ["analysis_session_id"]
            isOneToOne: false
            referencedRelation: "analysis_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "datasets_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_action_log: {
        Row: {
          created_at: string
          decision_id: string
          from_status: string | null
          id: string
          metadata: Json
          note: string | null
          to_status: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          decision_id: string
          from_status?: string | null
          id?: string
          metadata?: Json
          note?: string | null
          to_status?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          decision_id?: string
          from_status?: string | null
          id?: string
          metadata?: Json
          note?: string | null
          to_status?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_action_log_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
        ]
      }
      decisions: {
        Row: {
          accuracy_pct: number | null
          action: string
          actual_savings_sar: number | null
          applied_at: string | null
          baseline_snapshot: Json
          behavior_delta: Json | null
          branch_id: string | null
          commitment_status: string | null
          completed_at: string | null
          compliance_flags: Json | null
          confidence: string
          created_at: string
          deadline: string | null
          due_date: string | null
          escalation_level: number
          execution_status: string
          expected_impact: Json
          expected_sar: number | null
          explanation: Json
          id: string
          impact_measured_at: string | null
          impact_notes: string | null
          last_escalated_at: string | null
          locale_context: string
          owner_id: string | null
          owner_label: string | null
          projected_savings_sar: number | null
          risk_score: number | null
          session_id: string | null
          snoozed_until: string | null
          source_widgets: Json
          started_at: string | null
          status: string
          title: string
          tradeoffs: Json
          trust_snapshot: Json | null
          type: string
          updated_at: string
          user_id: string
          vendor: string | null
        }
        Insert: {
          accuracy_pct?: number | null
          action: string
          actual_savings_sar?: number | null
          applied_at?: string | null
          baseline_snapshot?: Json
          behavior_delta?: Json | null
          branch_id?: string | null
          commitment_status?: string | null
          completed_at?: string | null
          compliance_flags?: Json | null
          confidence?: string
          created_at?: string
          deadline?: string | null
          due_date?: string | null
          escalation_level?: number
          execution_status?: string
          expected_impact?: Json
          expected_sar?: number | null
          explanation?: Json
          id?: string
          impact_measured_at?: string | null
          impact_notes?: string | null
          last_escalated_at?: string | null
          locale_context?: string
          owner_id?: string | null
          owner_label?: string | null
          projected_savings_sar?: number | null
          risk_score?: number | null
          session_id?: string | null
          snoozed_until?: string | null
          source_widgets?: Json
          started_at?: string | null
          status?: string
          title: string
          tradeoffs?: Json
          trust_snapshot?: Json | null
          type: string
          updated_at?: string
          user_id: string
          vendor?: string | null
        }
        Update: {
          accuracy_pct?: number | null
          action?: string
          actual_savings_sar?: number | null
          applied_at?: string | null
          baseline_snapshot?: Json
          behavior_delta?: Json | null
          branch_id?: string | null
          commitment_status?: string | null
          completed_at?: string | null
          compliance_flags?: Json | null
          confidence?: string
          created_at?: string
          deadline?: string | null
          due_date?: string | null
          escalation_level?: number
          execution_status?: string
          expected_impact?: Json
          expected_sar?: number | null
          explanation?: Json
          id?: string
          impact_measured_at?: string | null
          impact_notes?: string | null
          last_escalated_at?: string | null
          locale_context?: string
          owner_id?: string | null
          owner_label?: string | null
          projected_savings_sar?: number | null
          risk_score?: number | null
          session_id?: string | null
          snoozed_until?: string | null
          source_widgets?: Json
          started_at?: string | null
          status?: string
          title?: string
          tradeoffs?: Json
          trust_snapshot?: Json | null
          type?: string
          updated_at?: string
          user_id?: string
          vendor?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "decisions_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "analysis_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      financial_facts: {
        Row: {
          account_code: string | null
          amount_sar: number
          branch_id: string | null
          created_at: string
          currency: string
          description: string | null
          id: string
          kind: string
          meta: Json
          period: string
          qty: number | null
          sku_code: string | null
          source_dataset_id: string | null
          supplier_name: string | null
          unit_cost_sar: number | null
          user_id: string
        }
        Insert: {
          account_code?: string | null
          amount_sar?: number
          branch_id?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          kind: string
          meta?: Json
          period: string
          qty?: number | null
          sku_code?: string | null
          source_dataset_id?: string | null
          supplier_name?: string | null
          unit_cost_sar?: number | null
          user_id: string
        }
        Update: {
          account_code?: string | null
          amount_sar?: number
          branch_id?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          kind?: string
          meta?: Json
          period?: string
          qty?: number | null
          sku_code?: string | null
          source_dataset_id?: string | null
          supplier_name?: string | null
          unit_cost_sar?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "financial_facts_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financial_facts_source_dataset_id_fkey"
            columns: ["source_dataset_id"]
            isOneToOne: false
            referencedRelation: "datasets"
            referencedColumns: ["id"]
          },
        ]
      }
      financial_rules: {
        Row: {
          created_at: string
          enabled: boolean
          id: string
          name: string
          params: Json
          rule_type: string
          severity: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          id?: string
          name: string
          params?: Json
          rule_type: string
          severity?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          id?: string
          name?: string
          params?: Json
          rule_type?: string
          severity?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      industry_benchmarks: {
        Row: {
          id: string
          kpi: string
          p25: number
          p50: number
          p75: number
          segment: string
          unit: string
          updated_at: string
        }
        Insert: {
          id?: string
          kpi: string
          p25: number
          p50: number
          p75: number
          segment: string
          unit?: string
          updated_at?: string
        }
        Update: {
          id?: string
          kpi?: string
          p25?: number
          p50?: number
          p75?: number
          segment?: string
          unit?: string
          updated_at?: string
        }
        Relationships: []
      }
      insights: {
        Row: {
          action: string | null
          analysis_session_id: string | null
          branch_id: string | null
          category: string | null
          confidence_score: number | null
          cost_context: string
          created_at: string
          data_sources: Json | null
          dataset_id: string | null
          dedup_hash: string | null
          deleted_at: string | null
          effort: string | null
          expected_outcome: string | null
          framework_category: string | null
          id: string
          impact: string
          last_seen_at: string
          locale_context: string
          occurrence_count: number
          priority: string
          priority_score: number | null
          promoted_decision_id: string | null
          recommendation: string
          risk: string | null
          situation: string
          so_what: string | null
          title: string
          user_id: string
        }
        Insert: {
          action?: string | null
          analysis_session_id?: string | null
          branch_id?: string | null
          category?: string | null
          confidence_score?: number | null
          cost_context?: string
          created_at?: string
          data_sources?: Json | null
          dataset_id?: string | null
          dedup_hash?: string | null
          deleted_at?: string | null
          effort?: string | null
          expected_outcome?: string | null
          framework_category?: string | null
          id?: string
          impact: string
          last_seen_at?: string
          locale_context?: string
          occurrence_count?: number
          priority?: string
          priority_score?: number | null
          promoted_decision_id?: string | null
          recommendation: string
          risk?: string | null
          situation: string
          so_what?: string | null
          title: string
          user_id: string
        }
        Update: {
          action?: string | null
          analysis_session_id?: string | null
          branch_id?: string | null
          category?: string | null
          confidence_score?: number | null
          cost_context?: string
          created_at?: string
          data_sources?: Json | null
          dataset_id?: string | null
          dedup_hash?: string | null
          deleted_at?: string | null
          effort?: string | null
          expected_outcome?: string | null
          framework_category?: string | null
          id?: string
          impact?: string
          last_seen_at?: string
          locale_context?: string
          occurrence_count?: number
          priority?: string
          priority_score?: number | null
          promoted_decision_id?: string | null
          recommendation?: string
          risk?: string | null
          situation?: string
          so_what?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "insights_analysis_session_id_fkey"
            columns: ["analysis_session_id"]
            isOneToOne: false
            referencedRelation: "analysis_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insights_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insights_dataset_id_fkey"
            columns: ["dataset_id"]
            isOneToOne: false
            referencedRelation: "datasets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insights_promoted_decision_id_fkey"
            columns: ["promoted_decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
        ]
      }
      integration_configs: {
        Row: {
          api_key_encrypted: string | null
          base_url: string | null
          created_at: string
          display_name: string
          id: string
          is_active: boolean
          last_sync_at: string | null
          last_sync_status: string | null
          provider_id: string
          provider_type: string
          settings: Json
          updated_at: string
          user_id: string
          webhook_secret: string | null
          webhook_url: string | null
        }
        Insert: {
          api_key_encrypted?: string | null
          base_url?: string | null
          created_at?: string
          display_name: string
          id?: string
          is_active?: boolean
          last_sync_at?: string | null
          last_sync_status?: string | null
          provider_id: string
          provider_type: string
          settings?: Json
          updated_at?: string
          user_id: string
          webhook_secret?: string | null
          webhook_url?: string | null
        }
        Update: {
          api_key_encrypted?: string | null
          base_url?: string | null
          created_at?: string
          display_name?: string
          id?: string
          is_active?: boolean
          last_sync_at?: string | null
          last_sync_status?: string | null
          provider_id?: string
          provider_type?: string
          settings?: Json
          updated_at?: string
          user_id?: string
          webhook_secret?: string | null
          webhook_url?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          active_branch_id: string | null
          created_at: string
          full_name: string | null
          id: string
          locale: string
          restaurant_name: string | null
          strategy_mode: string
          updated_at: string
        }
        Insert: {
          active_branch_id?: string | null
          created_at?: string
          full_name?: string | null
          id: string
          locale?: string
          restaurant_name?: string | null
          strategy_mode?: string
          updated_at?: string
        }
        Update: {
          active_branch_id?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          locale?: string
          restaurant_name?: string | null
          strategy_mode?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_active_branch_id_fkey"
            columns: ["active_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      scenarios: {
        Row: {
          baseline_session_id: string | null
          created_at: string
          id: string
          name: string
          params: Json
          projected: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          baseline_session_id?: string | null
          created_at?: string
          id?: string
          name: string
          params?: Json
          projected?: Json
          updated_at?: string
          user_id: string
        }
        Update: {
          baseline_session_id?: string | null
          created_at?: string
          id?: string
          name?: string
          params?: Json
          projected?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scenarios_baseline_session_id_fkey"
            columns: ["baseline_session_id"]
            isOneToOne: false
            referencedRelation: "analysis_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      sensitive_financials: {
        Row: {
          amount: number
          created_at: string
          currency: string
          deleted_at: string | null
          details: Json
          effective_date: string
          id: string
          party_name: string
          record_type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          deleted_at?: string | null
          details?: Json
          effective_date?: string
          id?: string
          party_name: string
          record_type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          deleted_at?: string | null
          details?: Json
          effective_date?: string
          id?: string
          party_name?: string
          record_type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      sku_catalog: {
        Row: {
          category: string | null
          created_at: string
          default_cost_sar: number | null
          default_price_sar: number | null
          id: string
          name: string | null
          sku_code: string
          unit: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          category?: string | null
          created_at?: string
          default_cost_sar?: number | null
          default_price_sar?: number | null
          id?: string
          name?: string | null
          sku_code: string
          unit?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string | null
          created_at?: string
          default_cost_sar?: number | null
          default_price_sar?: number | null
          id?: string
          name?: string | null
          sku_code?: string
          unit?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      suppliers: {
        Row: {
          created_at: string
          id: string
          name: string
          normalized_name: string
          tax_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          normalized_name: string
          tax_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          normalized_name?: string
          tax_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_corrections: {
        Row: {
          confidence: number | null
          corrected: Json
          created_at: string
          decision: string
          entity_id: string
          entity_type: string
          id: string
          kind: string
          original: Json
          reason: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          confidence?: number | null
          corrected?: Json
          created_at?: string
          decision: string
          entity_id: string
          entity_type: string
          id?: string
          kind: string
          original?: Json
          reason?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          confidence?: number | null
          corrected?: Json
          created_at?: string
          decision?: string
          entity_id?: string
          entity_type?: string
          id?: string
          kind?: string
          original?: Json
          reason?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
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
      sensitive_financials_summary: {
        Row: {
          currency: string | null
          line_count: number | null
          period_month: string | null
          record_type: string | null
          total_amount: number | null
          user_id: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      bump_ai_usage: {
        Args: { _persona: string; _tokens_in: number; _tokens_out: number }
        Returns: {
          call_count: number
          id: string
          period_month: string
          persona: string
          soft_limit: number
          tokens_in: number
          tokens_out: number
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "ai_usage"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      detect_text_locale: { Args: { _text: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      map_insight_to_decision_type: {
        Args: { _category: string; _framework: string }
        Returns: string
      }
      record_audit: {
        Args: {
          _action_type: string
          _entity_id: string
          _entity_type: string
          _error?: string
          _metadata?: Json
          _new_value?: Json
          _old_value?: Json
          _success?: boolean
        }
        Returns: string
      }
      seed_default_rules: { Args: { _user_id: string }; Returns: undefined }
    }
    Enums: {
      app_role:
        | "admin"
        | "moderator"
        | "user"
        | "ceo"
        | "finance"
        | "operations"
        | "branch_manager"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      app_role: [
        "admin",
        "moderator",
        "user",
        "ceo",
        "finance",
        "operations",
        "branch_manager",
      ],
    },
  },
} as const
