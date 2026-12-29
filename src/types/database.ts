export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type ChapterVisibility = "private" | "shareable" | "profile";

export type Database = {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          email: string;
          display_name: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          email: string;
          display_name?: string | null;
          created_at?: string;
        };
        Update: {
          email?: string;
          display_name?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      chapters: {
        Row: {
          id: string;
          owner_id: string;
          parent_chapter_id: string | null;
          sort_order: number;
          country: string | null;
          countries: string[];
          region: string | null;
          city: string | null;
          category: string | null;
          tag: string | null;
          title: string;
          subtitle: string | null;
          event_date: string | null;
          end_date: string | null;
          visibility: ChapterVisibility;
          allow_downloads: boolean;
          view_count: number;
          share_token: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          parent_chapter_id?: string | null;
          sort_order?: number;
          country?: string | null;
          countries?: string[];
          region?: string | null;
          city?: string | null;
          category?: string | null;
          tag?: string | null;
          title: string;
          subtitle?: string | null;
          event_date?: string | null;
          end_date?: string | null;
          visibility?: ChapterVisibility;
          allow_downloads?: boolean;
          view_count?: number;
          share_token?: string;
          created_at?: string;
        };
        Update: {
          owner_id?: string;
          parent_chapter_id?: string | null;
          sort_order?: number;
          country?: string | null;
          countries?: string[];
          region?: string | null;
          city?: string | null;
          category?: string | null;
          tag?: string | null;
          title?: string;
          subtitle?: string | null;
          event_date?: string | null;
          end_date?: string | null;
          visibility?: ChapterVisibility;
          allow_downloads?: boolean;
          view_count?: number;
          share_token?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chapters_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chapters_parent_chapter_id_fkey";
            columns: ["parent_chapter_id"];
            isOneToOne: false;
            referencedRelation: "chapters";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          id: string;
          username: string | null;
          display_name: string | null;
          bio: string | null;
          avatar_key: string | null;
          favorite_countries: string[];
          preferred_currency: string;
          quick_converter_currency: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          username?: string | null;
          display_name?: string | null;
          bio?: string | null;
          avatar_key?: string | null;
          favorite_countries?: string[];
          preferred_currency?: string;
          quick_converter_currency?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          username?: string | null;
          display_name?: string | null;
          bio?: string | null;
          avatar_key?: string | null;
          favorite_countries?: string[];
          preferred_currency?: string;
          quick_converter_currency?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      trip_plans: {
        Row: {
          id: string;
          owner_id: string;
          chapter_id: string | null;
          title: string;
          country: string | null;
          start_date: string | null;
          end_date: string | null;
          share_token: string;
          show_on_chapter: boolean;
          companion_enabled: boolean;
          pin_version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          chapter_id?: string | null;
          title: string;
          country?: string | null;
          start_date?: string | null;
          end_date?: string | null;
          share_token: string;
          show_on_chapter?: boolean;
          companion_enabled?: boolean;
          pin_version?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          owner_id?: string;
          chapter_id?: string | null;
          title?: string;
          country?: string | null;
          start_date?: string | null;
          end_date?: string | null;
          share_token?: string;
          show_on_chapter?: boolean;
          companion_enabled?: boolean;
          pin_version?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "trip_plans_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "trip_plans_chapter_id_fkey";
            columns: ["chapter_id"];
            isOneToOne: true;
            referencedRelation: "chapters";
            referencedColumns: ["id"];
          },
        ];
      };
      trip_plan_days: {
        Row: {
          id: string;
          plan_id: string;
          day_number: number;
          plan_date: string | null;
          title: string;
          summary: string | null;
          night_area: string | null;
          stay_name: string | null;
          stay_map_url: string | null;
          stay_latitude: number | null;
          stay_longitude: number | null;
          transports: string[];
          linked_subchapter_id: string | null;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          plan_id: string;
          day_number: number;
          plan_date?: string | null;
          title?: string;
          summary?: string | null;
          night_area?: string | null;
          stay_name?: string | null;
          stay_map_url?: string | null;
          stay_latitude?: number | null;
          stay_longitude?: number | null;
          transports?: string[];
          linked_subchapter_id?: string | null;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          plan_id?: string;
          day_number?: number;
          plan_date?: string | null;
          title?: string;
          summary?: string | null;
          night_area?: string | null;
          stay_name?: string | null;
          stay_map_url?: string | null;
          stay_latitude?: number | null;
          stay_longitude?: number | null;
          transports?: string[];
          linked_subchapter_id?: string | null;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "trip_plan_days_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "trip_plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "trip_plan_days_linked_subchapter_id_fkey";
            columns: ["linked_subchapter_id"];
            isOneToOne: false;
            referencedRelation: "chapters";
            referencedColumns: ["id"];
          },
        ];
      };
      trip_plan_stops: {
        Row: {
          id: string;
          day_id: string;
          plan_id: string;
          start_time: string | null;
          title: string;
          address: string | null;
          map_url: string | null;
          latitude: number | null;
          longitude: number | null;
          drive_duration: string | null;
          notes: string | null;
          backup_option: string | null;
          added_by: string | null;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          day_id: string;
          plan_id: string;
          start_time?: string | null;
          title: string;
          address?: string | null;
          map_url?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          drive_duration?: string | null;
          notes?: string | null;
          backup_option?: string | null;
          added_by?: string | null;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          day_id?: string;
          plan_id?: string;
          start_time?: string | null;
          title?: string;
          address?: string | null;
          map_url?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          drive_duration?: string | null;
          notes?: string | null;
          backup_option?: string | null;
          added_by?: string | null;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "trip_plan_stops_day_id_fkey";
            columns: ["day_id"];
            isOneToOne: false;
            referencedRelation: "trip_plan_days";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "trip_plan_stops_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "trip_plans";
            referencedColumns: ["id"];
          },
        ];
      };
      photos: {
        Row: {
          id: string;
          chapter_id: string;
          src: string;
          original_key: string | null;
          display_key: string | null;
          thumb_key: string | null;
          media_type: "photo" | "video";
          video_key: string | null;
          video_mime_type: string | null;
          video_duration_seconds: number | null;
          video_size_bytes: number | null;
          is_cover: boolean;
          file_size_bytes: number | null;
          file_hash: string | null;
          original_filename: string | null;
          alt: string;
          aspect_ratio: string;
          orientation: "landscape" | "portrait";
          caption: string | null;
          camera: string | null;
          lens: string | null;
          aperture: string | null;
          shutter_speed: string | null;
          iso: number | null;
          gps_latitude: number | null;
          gps_longitude: number | null;
          taken_at: string | null;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          chapter_id: string;
          src: string;
          original_key?: string | null;
          display_key?: string | null;
          thumb_key?: string | null;
          media_type?: "photo" | "video";
          video_key?: string | null;
          video_mime_type?: string | null;
          video_duration_seconds?: number | null;
          video_size_bytes?: number | null;
          is_cover?: boolean;
          file_size_bytes?: number | null;
          file_hash?: string | null;
          original_filename?: string | null;
          alt?: string;
          aspect_ratio?: string;
          orientation?: "landscape" | "portrait";
          caption?: string | null;
          camera?: string | null;
          lens?: string | null;
          aperture?: string | null;
          shutter_speed?: string | null;
          iso?: number | null;
          gps_latitude?: number | null;
          gps_longitude?: number | null;
          taken_at?: string | null;
          sort_order?: number;
          created_at?: string;
        };
        Update: {
          chapter_id?: string;
          src?: string;
          original_key?: string | null;
          display_key?: string | null;
          thumb_key?: string | null;
          media_type?: "photo" | "video";
          video_key?: string | null;
          video_mime_type?: string | null;
          video_duration_seconds?: number | null;
          video_size_bytes?: number | null;
          is_cover?: boolean;
          file_size_bytes?: number | null;
          file_hash?: string | null;
          original_filename?: string | null;
          alt?: string;
          aspect_ratio?: string;
          orientation?: "landscape" | "portrait";
          caption?: string | null;
          camera?: string | null;
          lens?: string | null;
          aperture?: string | null;
          shutter_speed?: string | null;
          iso?: number | null;
          gps_latitude?: number | null;
          gps_longitude?: number | null;
          taken_at?: string | null;
          sort_order?: number;
          created_at?: string;
        };
        Relationships: [{
          foreignKeyName: "photos_chapter_id_fkey";
          columns: ["chapter_id"];
          isOneToOne: false;
          referencedRelation: "chapters";
          referencedColumns: ["id"];
        }];
      };
      interactions: {
        Row: {
          id: string;
          chapter_id: string;
          photo_id: string | null;
          user_id: string | null;
          guest_name: string | null;
          kind: "note" | "reaction";
          body: string | null;
          emoji: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          chapter_id: string;
          photo_id?: string | null;
          user_id?: string | null;
          guest_name?: string | null;
          kind: "note" | "reaction";
          body?: string | null;
          emoji?: string | null;
          created_at?: string;
        };
        Update: {
          chapter_id?: string;
          photo_id?: string | null;
          user_id?: string | null;
          guest_name?: string | null;
          kind?: "note" | "reaction";
          body?: string | null;
          emoji?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "interactions_chapter_id_fkey";
            columns: ["chapter_id"];
            isOneToOne: false;
            referencedRelation: "chapters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "interactions_photo_id_fkey";
            columns: ["photo_id"];
            isOneToOne: false;
            referencedRelation: "photos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "interactions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      photo_reactions: {
        Row: {
          id: string;
          photo_id: string;
          emoji: "❤️" | "🔥" | "✨" | "👏";
          visitor_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          photo_id: string;
          emoji: "❤️" | "🔥" | "✨" | "👏";
          visitor_id: string;
          created_at?: string;
        };
        Update: {
          photo_id?: string;
          emoji?: "❤️" | "🔥" | "✨" | "👏";
          visitor_id?: string;
          created_at?: string;
        };
        Relationships: [{
          foreignKeyName: "photo_reactions_photo_id_fkey";
          columns: ["photo_id"];
          isOneToOne: false;
          referencedRelation: "photos";
          referencedColumns: ["id"];
        }];
      };
      photo_notes: {
        Row: {
          id: string;
          photo_id: string;
          author_name: string;
          body: string;
          created_at: string;
          user_id: string | null;
          guest_token_hash: string | null;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          photo_id: string;
          author_name: string;
          body: string;
          created_at?: string;
          user_id?: string | null;
          guest_token_hash?: string | null;
          updated_at?: string | null;
        };
        Update: {
          photo_id?: string;
          author_name?: string;
          body?: string;
          created_at?: string;
          user_id?: string | null;
          guest_token_hash?: string | null;
          updated_at?: string | null;
        };
        Relationships: [{
          foreignKeyName: "photo_notes_photo_id_fkey";
          columns: ["photo_id"];
          isOneToOne: false;
          referencedRelation: "photos";
          referencedColumns: ["id"];
        }];
      };
      rate_limit_events: {
        Row: {
          id: number;
          bucket: string;
          created_at: string;
        };
        Insert: {
          bucket: string;
          created_at?: string;
        };
        Update: {
          bucket?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      expense_trackers: {
        Row: {
          id: string;
          owner_id: string;
          title: string;
          base_currency: string;
          fx_rates: Json;
          chapter_id: string | null;
          plan_id: string | null;
          share_token: string;
          companion_enabled: boolean;
          pin_version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          title: string;
          base_currency?: string;
          fx_rates?: Json;
          chapter_id?: string | null;
          plan_id?: string | null;
          share_token: string;
          companion_enabled?: boolean;
          pin_version?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          owner_id?: string;
          title?: string;
          base_currency?: string;
          fx_rates?: Json;
          chapter_id?: string | null;
          plan_id?: string | null;
          share_token?: string;
          companion_enabled?: boolean;
          pin_version?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "expense_trackers_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_trackers_chapter_id_fkey";
            columns: ["chapter_id"];
            isOneToOne: true;
            referencedRelation: "chapters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_trackers_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: true;
            referencedRelation: "trip_plans";
            referencedColumns: ["id"];
          },
        ];
      };
      expense_tracker_members: {
        Row: {
          id: string;
          tracker_id: string;
          name: string;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          tracker_id: string;
          name: string;
          sort_order?: number;
          created_at?: string;
        };
        Update: {
          tracker_id?: string;
          name?: string;
          sort_order?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "expense_tracker_members_tracker_id_fkey";
            columns: ["tracker_id"];
            isOneToOne: false;
            referencedRelation: "expense_trackers";
            referencedColumns: ["id"];
          },
        ];
      };
      expense_entries: {
        Row: {
          id: string;
          tracker_id: string;
          client_tx_id: string | null;
          entry_type: "expense" | "settlement";
          title: string;
          category: string;
          amount_minor: number;
          currency: string;
          fx_rate: number;
          base_amount_minor: number;
          paid_by_member_id: string;
          split_type: "equal" | "exact" | "shares" | "settlement";
          plan_day_id: string | null;
          expense_date: string | null;
          notes: string | null;
          added_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tracker_id: string;
          client_tx_id?: string | null;
          entry_type?: "expense" | "settlement";
          title: string;
          category?: string;
          amount_minor: number;
          currency: string;
          fx_rate: number;
          base_amount_minor: number;
          paid_by_member_id: string;
          split_type?: "equal" | "exact" | "shares" | "settlement";
          plan_day_id?: string | null;
          expense_date?: string | null;
          notes?: string | null;
          added_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          tracker_id?: string;
          client_tx_id?: string | null;
          entry_type?: "expense" | "settlement";
          title?: string;
          category?: string;
          amount_minor?: number;
          currency?: string;
          fx_rate?: number;
          base_amount_minor?: number;
          paid_by_member_id?: string;
          split_type?: "equal" | "exact" | "shares" | "settlement";
          plan_day_id?: string | null;
          expense_date?: string | null;
          notes?: string | null;
          added_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "expense_entries_tracker_id_fkey";
            columns: ["tracker_id"];
            isOneToOne: false;
            referencedRelation: "expense_trackers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_entries_paid_by_member_id_fkey";
            columns: ["paid_by_member_id"];
            isOneToOne: false;
            referencedRelation: "expense_tracker_members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_entries_plan_day_id_fkey";
            columns: ["plan_day_id"];
            isOneToOne: false;
            referencedRelation: "trip_plan_days";
            referencedColumns: ["id"];
          },
        ];
      };
      expense_entry_splits: {
        Row: {
          id: string;
          entry_id: string;
          member_id: string;
          share_value: number | null;
          amount_minor: number;
          base_amount_minor: number;
        };
        Insert: {
          id?: string;
          entry_id: string;
          member_id: string;
          share_value?: number | null;
          amount_minor: number;
          base_amount_minor: number;
        };
        Update: {
          entry_id?: string;
          member_id?: string;
          share_value?: number | null;
          amount_minor?: number;
          base_amount_minor?: number;
        };
        Relationships: [
          {
            foreignKeyName: "expense_entry_splits_entry_id_fkey";
            columns: ["entry_id"];
            isOneToOne: false;
            referencedRelation: "expense_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_entry_splits_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "expense_tracker_members";
            referencedColumns: ["id"];
          },
        ];
      };
      trip_vaults: {
        Row: {
          id: string;
          owner_id: string;
          title: string;
          country: string | null;
          start_date: string | null;
          end_date: string | null;
          chapter_id: string | null;
          plan_id: string | null;
          finance_tracker_id: string | null;
          share_token: string;
          companion_enabled: boolean;
          pin_version: number;
          inbound_email_token: string | null;
          inbound_email_enabled: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          title: string;
          country?: string | null;
          start_date?: string | null;
          end_date?: string | null;
          chapter_id?: string | null;
          plan_id?: string | null;
          finance_tracker_id?: string | null;
          share_token: string;
          companion_enabled?: boolean;
          pin_version?: number;
          inbound_email_token?: string | null;
          inbound_email_enabled?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          owner_id?: string;
          title?: string;
          country?: string | null;
          start_date?: string | null;
          end_date?: string | null;
          chapter_id?: string | null;
          plan_id?: string | null;
          finance_tracker_id?: string | null;
          share_token?: string;
          companion_enabled?: boolean;
          pin_version?: number;
          inbound_email_token?: string | null;
          inbound_email_enabled?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "trip_vaults_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "trip_vaults_chapter_id_fkey";
            columns: ["chapter_id"];
            isOneToOne: true;
            referencedRelation: "chapters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "trip_vaults_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: true;
            referencedRelation: "trip_plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "trip_vaults_finance_tracker_id_fkey";
            columns: ["finance_tracker_id"];
            isOneToOne: true;
            referencedRelation: "expense_trackers";
            referencedColumns: ["id"];
          },
        ];
      };
      vault_bookings: {
        Row: {
          id: string;
          vault_id: string;
          category:
            | "flight"
            | "hotel"
            | "car_rental"
            | "train_ferry"
            | "tour"
            | "ticket"
            | "insurance"
            | "other";
          status: "confirmed" | "pending" | "cancelled";
          visibility: "personal" | "shared";
          title: string;
          provider: string | null;
          confirmation_code: string | null;
          start_at: string | null;
          end_at: string | null;
          timezone: string | null;
          end_timezone: string | null;
          all_day: boolean;
          location_name: string | null;
          address: string | null;
          local_address: string | null;
          map_url: string | null;
          free_cancel_until: string | null;
          amount_minor: number | null;
          currency: string | null;
          details_json: Json;
          notes: string | null;
          pushed_plan_stop_id: string | null;
          pushed_finance_entry_id: string | null;
          source: "manual" | "ai_import" | "email_forward";
          source_type: "manual" | "ai_import" | "email_inbound";
          source_ref: string | null;
          needs_review: boolean;
          source_email_message_id: string | null;
          source_email_from: string | null;
          source_email_subject: string | null;
          source_email_received_at: string | null;
          email_text_body: string | null;
          email_html_snapshot: string | null;
          has_email_body: boolean;
          has_email_html: boolean;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          vault_id: string;
          category?:
            | "flight"
            | "hotel"
            | "car_rental"
            | "train_ferry"
            | "tour"
            | "ticket"
            | "insurance"
            | "other";
          status?: "confirmed" | "pending" | "cancelled";
          visibility?: "personal" | "shared";
          title: string;
          provider?: string | null;
          confirmation_code?: string | null;
          start_at?: string | null;
          end_at?: string | null;
          timezone?: string | null;
          end_timezone?: string | null;
          all_day?: boolean;
          location_name?: string | null;
          address?: string | null;
          local_address?: string | null;
          map_url?: string | null;
          free_cancel_until?: string | null;
          amount_minor?: number | null;
          currency?: string | null;
          details_json?: Json;
          notes?: string | null;
          pushed_plan_stop_id?: string | null;
          pushed_finance_entry_id?: string | null;
          source?: "manual" | "ai_import" | "email_forward";
          source_type?: "manual" | "ai_import" | "email_inbound";
          source_ref?: string | null;
          needs_review?: boolean;
          source_email_message_id?: string | null;
          source_email_from?: string | null;
          source_email_subject?: string | null;
          source_email_received_at?: string | null;
          email_text_body?: string | null;
          email_html_snapshot?: string | null;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          vault_id?: string;
          category?:
            | "flight"
            | "hotel"
            | "car_rental"
            | "train_ferry"
            | "tour"
            | "ticket"
            | "insurance"
            | "other";
          status?: "confirmed" | "pending" | "cancelled";
          visibility?: "personal" | "shared";
          title?: string;
          provider?: string | null;
          confirmation_code?: string | null;
          start_at?: string | null;
          end_at?: string | null;
          timezone?: string | null;
          end_timezone?: string | null;
          all_day?: boolean;
          location_name?: string | null;
          address?: string | null;
          local_address?: string | null;
          map_url?: string | null;
          free_cancel_until?: string | null;
          amount_minor?: number | null;
          currency?: string | null;
          details_json?: Json;
          notes?: string | null;
          pushed_plan_stop_id?: string | null;
          pushed_finance_entry_id?: string | null;
          source?: "manual" | "ai_import" | "email_forward";
          source_type?: "manual" | "ai_import" | "email_inbound";
          source_ref?: string | null;
          needs_review?: boolean;
          source_email_message_id?: string | null;
          source_email_from?: string | null;
          source_email_subject?: string | null;
          source_email_received_at?: string | null;
          email_text_body?: string | null;
          email_html_snapshot?: string | null;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "vault_bookings_vault_id_fkey";
            columns: ["vault_id"];
            isOneToOne: false;
            referencedRelation: "trip_vaults";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "vault_bookings_pushed_plan_stop_id_fkey";
            columns: ["pushed_plan_stop_id"];
            isOneToOne: false;
            referencedRelation: "trip_plan_stops";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "vault_bookings_pushed_finance_entry_id_fkey";
            columns: ["pushed_finance_entry_id"];
            isOneToOne: false;
            referencedRelation: "expense_entries";
            referencedColumns: ["id"];
          },
        ];
      };
      vault_attachments: {
        Row: {
          id: string;
          vault_id: string;
          booking_id: string;
          owner_id: string;
          r2_key: string;
          original_filename: string;
          mime_type:
            | "application/pdf"
            | "image/jpeg"
            | "image/png"
            | "image/webp";
          file_size_bytes: number;
          file_hash: string | null;
          is_primary: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          vault_id: string;
          booking_id: string;
          owner_id: string;
          r2_key: string;
          original_filename: string;
          mime_type:
            | "application/pdf"
            | "image/jpeg"
            | "image/png"
            | "image/webp";
          file_size_bytes: number;
          file_hash?: string | null;
          is_primary?: boolean;
          created_at?: string;
        };
        Update: {
          vault_id?: string;
          booking_id?: string;
          owner_id?: string;
          r2_key?: string;
          original_filename?: string;
          mime_type?:
            | "application/pdf"
            | "image/jpeg"
            | "image/png"
            | "image/webp";
          file_size_bytes?: number;
          file_hash?: string | null;
          is_primary?: boolean;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "vault_attachments_vault_id_fkey";
            columns: ["vault_id"];
            isOneToOne: false;
            referencedRelation: "trip_vaults";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "vault_attachments_booking_id_fkey";
            columns: ["booking_id"];
            isOneToOne: false;
            referencedRelation: "vault_bookings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "vault_attachments_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      trip_companion_links: {
        Row: {
          id: string;
          owner_id: string;
          chapter_id: string | null;
          plan_id: string | null;
          finance_tracker_id: string | null;
          vault_id: string | null;
          token: string;
          is_enabled: boolean;
          share_plan: boolean;
          share_finance: boolean;
          share_vault: boolean;
          pin_hash: string | null;
          pin_salt: string | null;
          pin_version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          chapter_id?: string | null;
          plan_id?: string | null;
          finance_tracker_id?: string | null;
          vault_id?: string | null;
          token?: string;
          is_enabled?: boolean;
          share_plan?: boolean;
          share_finance?: boolean;
          share_vault?: boolean;
          pin_hash?: string | null;
          pin_salt?: string | null;
          pin_version?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          chapter_id?: string | null;
          plan_id?: string | null;
          finance_tracker_id?: string | null;
          vault_id?: string | null;
          token?: string;
          is_enabled?: boolean;
          share_plan?: boolean;
          share_finance?: boolean;
          share_vault?: boolean;
          pin_hash?: string | null;
          pin_salt?: string | null;
          pin_version?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      consume_rate_limit: {
        Args: {
          p_bucket: string;
          p_limit: number;
          p_window_seconds: number;
        };
        Returns: Array<{
          allowed: boolean;
          retry_after_seconds: number;
        }>;
      };
      check_rate_limit_count: {
        Args: {
          p_bucket: string;
          p_window_seconds: number;
        };
        Returns: number;
      };
      record_rate_limit_event: {
        Args: {
          p_bucket: string;
          p_window_seconds: number;
        };
        Returns: number;
      };
      clear_rate_limit_bucket: {
        Args: {
          p_bucket: string;
        };
        Returns: undefined;
      };
      get_trip_plan_companion_auth: {
        Args: { p_share_token: string };
        Returns: Array<{
          id: string;
          title: string;
          companion_enabled: boolean;
          pin_hash: string | null;
          pin_salt: string | null;
          pin_version: number;
        }>;
      };
      owner_set_trip_plan_companion: {
        Args: {
          p_plan_id: string;
          p_companion_enabled: boolean;
          p_pin_hash?: string | null;
          p_pin_salt?: string | null;
          p_share_token?: string | null;
        };
        Returns: Array<{
          share_token: string;
          companion_enabled: boolean;
          has_pin: boolean;
          pin_version: number;
        }>;
      };
      get_trip_plan_companion_details: {
        Args: { p_plan_id: string; p_allow_owner?: boolean };
        Returns: Json;
      };
      companion_add_trip_plan_day: {
        Args: {
          p_plan_id: string;
          p_title?: string | null;
          p_plan_date?: string | null;
          p_summary?: string | null;
          p_night_area?: string | null;
          p_stay_name?: string | null;
          p_stay_map_url?: string | null;
          p_transports?: string[];
          p_allow_owner?: boolean;
        };
        Returns: Json;
      };
      companion_update_trip_plan_day: {
        Args: {
          p_plan_id: string;
          p_day_id: string;
          p_title: string;
          p_plan_date: string | null;
          p_summary: string | null;
          p_night_area?: string | null;
          p_stay_name?: string | null;
          p_stay_map_url?: string | null;
          p_transports?: string[];
          p_allow_owner?: boolean;
        };
        Returns: Json;
      };
      companion_add_trip_plan_stop: {
        Args: {
          p_plan_id: string;
          p_day_id: string;
          p_start_time: string | null;
          p_title: string;
          p_address: string | null;
          p_map_url: string | null;
          p_drive_duration: string | null;
          p_notes: string | null;
          p_backup_option: string | null;
          p_added_by: string;
          p_allow_owner?: boolean;
        };
        Returns: Json;
      };
      companion_update_trip_plan_stop: {
        Args: {
          p_plan_id: string;
          p_stop_id: string;
          p_start_time: string | null;
          p_title: string;
          p_address: string | null;
          p_map_url: string | null;
          p_drive_duration: string | null;
          p_notes: string | null;
          p_backup_option: string | null;
          p_allow_owner?: boolean;
        };
        Returns: Json;
      };
      companion_delete_trip_plan_stop: {
        Args: {
          p_plan_id: string;
          p_stop_id: string;
          p_allow_owner?: boolean;
        };
        Returns: boolean;
      };
      companion_reorder_trip_plan_stops: {
        Args: {
          p_plan_id: string;
          p_day_id: string;
          p_ordered_stop_ids: string[];
          p_allow_owner?: boolean;
        };
        Returns: boolean;
      };
      get_public_chapter_trip_plan: {
        Args: { p_chapter_id: string };
        Returns: Json;
      };
      increment_chapter_view_count: {
        Args: { target_chapter_id: string };
        Returns: undefined;
      };
      update_own_photo_note: {
        Args: {
          p_note_id: string;
          p_body: string;
          p_guest_token_hash?: string | null;
        };
        Returns: boolean;
      };
      delete_owned_photo_note: {
        Args: {
          p_note_id: string;
          p_guest_token_hash?: string | null;
        };
        Returns: boolean;
      };
      get_photo_notes_with_permissions: {
        Args: {
          p_photo_ids: string[];
          p_guest_token_hash?: string | null;
        };
        Returns: Array<{
          id: string;
          photo_id: string;
          author_name: string;
          body: string;
          created_at: string;
          updated_at: string | null;
          can_edit: boolean;
          can_delete: boolean;
        }>;
      };
      set_chapter_cover: {
        Args: { p_chapter_id: string; p_photo_id: string };
        Returns: undefined;
      };
      get_user_quota_usage: {
        Args: Record<string, never>;
        Returns: {
          top_level_chapter_count: number;
          total_storage_bytes: number;
        }[];
      };
      get_dashboard_summary_counts: {
        Args: Record<string, never>;
        Returns: Json;
      };
      owner_set_finance_companion: {
        Args: {
          p_tracker_id: string;
          p_companion_enabled: boolean;
          p_pin_hash?: string | null;
          p_pin_salt?: string | null;
          p_share_token?: string | null;
        };
        Returns: Array<{
          share_token: string;
          companion_enabled: boolean;
          has_pin: boolean;
          pin_version: number;
        }>;
      };
      get_finance_companion_auth: {
        Args: { p_share_token: string };
        Returns: Array<{
          tracker_id: string;
          title: string;
          companion_enabled: boolean;
          pin_hash: string | null;
          pin_salt: string | null;
          pin_version: number;
        }>;
      };
      get_finance_companion_tracker: {
        Args: { p_tracker_id: string };
        Returns: Json;
      };
      upsert_finance_companion_entry: {
        Args: {
          p_tracker_id: string;
          p_entry_id: string | null;
          p_client_tx_id: string | null;
          p_entry_type: string;
          p_title: string;
          p_category: string;
          p_amount_minor: number;
          p_currency: string;
          p_fx_rate: number;
          p_base_amount_minor: number;
          p_paid_by_member_id: string;
          p_split_type: string;
          p_plan_day_id: string | null;
          p_expense_date: string | null;
          p_notes: string | null;
          p_added_by: string | null;
          p_splits: Json;
        };
        Returns: Json;
      };
      delete_finance_companion_entry: {
        Args: {
          p_tracker_id: string;
          p_entry_id: string;
        };
        Returns: boolean;
      };
      owner_set_vault_companion: {
        Args: {
          p_vault_id: string;
          p_companion_enabled: boolean;
          p_pin_hash?: string | null;
          p_pin_salt?: string | null;
          p_share_token?: string | null;
        };
        Returns: Array<{
          share_token: string;
          companion_enabled: boolean;
          has_pin: boolean;
          pin_version: number;
        }>;
      };
      get_vault_companion_auth: {
        Args: { p_share_token: string };
        Returns: Array<{
          vault_id: string;
          title: string;
          companion_enabled: boolean;
          pin_hash: string | null;
          pin_salt: string | null;
          pin_version: number;
        }>;
      };
      get_vault_companion_data: {
        Args: { p_vault_id: string };
        Returns: Json;
      };
      get_vault_companion_attachment: {
        Args: {
          p_vault_id: string;
          p_attachment_id: string;
        };
        Returns: Array<{
          r2_key: string;
          original_filename: string;
          mime_type: string;
          file_size_bytes: number;
        }>;
      };
      get_unified_companion_auth: {
        Args: { p_token: string };
        Returns: Array<{
          link_id: string;
          title: string;
          is_enabled: boolean;
          pin_hash: string | null;
          pin_salt: string | null;
          pin_version: number;
          share_plan: boolean;
          share_finance: boolean;
          share_vault: boolean;
        }>;
      };
      get_unified_companion_trip: {
        Args: { p_token: string };
        Returns: Json;
      };
      get_owner_storage_bytes: {
        Args: { p_owner_id: string };
        Returns: number;
      };
      get_companion_booking_email: {
        Args: {
          p_token: string;
          p_booking_id: string;
        };
        Returns: Array<{
          booking_id: string;
          source_email_subject: string | null;
          source_email_received_at: string | null;
          email_text_body: string | null;
          email_html_snapshot: string | null;
        }>;
      };
      get_vault_companion_booking_email: {
        Args: {
          p_vault_id: string;
          p_booking_id: string;
        };
        Returns: Array<{
          booking_id: string;
          source_email_subject: string | null;
          source_email_received_at: string | null;
          email_text_body: string | null;
          email_html_snapshot: string | null;
        }>;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
