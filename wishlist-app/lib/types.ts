// Database types generated from schema
export type Json = string | number | boolean | null | { [key: string]: Json } | Json[];

export type GroupRole = "admin" | "member";

/** The parts of an item a giver should know about when they change */
export type ItemSnapshot = {
  name: string;
  description: string | null;
  price: number | null;
  /** Missing on snapshots from before items had a currency */
  currency?: string;
  url: string | null;
  quantity: number;
};

/** A row of my_gifts(): something the signed-in user is giving */
export type MyGift = ItemSnapshot & {
  claim_id: string;
  item_id: string;
  quantity_claimed: number;
  is_purchased: boolean;
  seen_item: ItemSnapshot | null;
  is_secret_gift: boolean;
  removed_at: string | null;
  received_at: string | null;
  person_id: string;
  person_name: string;
  person_image: string | null;
  wishlist_id: string | null;
  wishlist_title: string | null;
  occasion_date: string | null;
  can_open_list: boolean;
  list_deleted_at: string | null;
  list_closed_at: string | null;
  total_claimed: number;
  /** Your own note on the claim */
  notes: string | null;
};

export interface Database {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          email: string | null;
          name: string;
          profile_image: string | null;
          managed_by_user_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          email?: string | null;
          name: string;
          profile_image?: string | null;
          managed_by_user_id?: string | null;
        };
        Update: {
          name?: string;
          profile_image?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "users_managed_by_user_id_fkey";
            columns: ["managed_by_user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          }
        ];
      };
      groups: {
        Row: {
          id: string;
          name: string;
          description: string | null;
          created_by: string;
          invite_code: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          name: string;
          description?: string | null;
          created_by: string;
        };
        Update: {
          name?: string;
          description?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "groups_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          }
        ];
      };
      group_members: {
        Row: {
          id: string;
          user_id: string;
          group_id: string;
          role: GroupRole;
          joined_at: string;
        };
        Insert: {
          user_id: string;
          group_id: string;
          role?: GroupRole;
        };
        Update: {
          role?: GroupRole;
        };
        Relationships: [
          {
            foreignKeyName: "group_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "group_members_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "groups";
            referencedColumns: ["id"];
          }
        ];
      };
      wishlists: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          description: string | null;
          occasion_date: string | null;
          /** Never set on rows the app can read: deleted lists only show up through my_gifts() */
          deleted_at: string | null;
          /** The one everyone starts with. No date, can't be deleted. */
          is_general: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          title: string;
          description?: string | null;
          occasion_date?: string | null;
        };
        Update: {
          title?: string;
          description?: string | null;
          occasion_date?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wishlists_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          }
        ];
      };
      wishlist_groups: {
        Row: {
          id: string;
          wishlist_id: string;
          group_id: string;
          /** Null once that account is deleted */
          added_by: string | null;
          added_at: string;
        };
        Insert: {
          wishlist_id: string;
          group_id: string;
          added_by: string;
        };
        Update: {
          added_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wishlist_groups_wishlist_id_fkey";
            columns: ["wishlist_id"];
            isOneToOne: false;
            referencedRelation: "wishlists";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "wishlist_groups_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "groups";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "wishlist_groups_added_by_fkey";
            columns: ["added_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          }
        ];
      };
      items: {
        Row: {
          id: string;
          wishlist_id: string | null;
          added_by_user_id: string;
          /** Whose item this is. On a wishlist, always the list's owner. */
          for_user_id: string;
          is_secret_gift: boolean;
          name: string;
          description: string | null;
          price: number | null;
          currency: string;
          most_wanted: boolean;
          url: string | null;
          image_url: string | null;
          get_by_date: string | null;
          get_by_label: string | null;
          quantity: number;
          category: string | null;
          removed_at: string | null;
          /** Set when the owner has it now, from anyone */
          received_at: string | null;
          /** Set while the item is loose because its list closed */
          list_closed_at: string | null;
          /** Set on a copy of a favourite */
          from_favourite_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          wishlist_id?: string | null;
          added_by_user_id: string;
          for_user_id?: string;
          is_secret_gift?: boolean;
          name: string;
          description?: string | null;
          price?: number | null;
          currency?: string;
          most_wanted?: boolean;
          url?: string | null;
          image_url?: string | null;
          get_by_date?: string | null;
          get_by_label?: string | null;
          quantity?: number;
          category?: string | null;
        };
        Update: {
          wishlist_id?: string | null;
          name?: string;
          description?: string | null;
          price?: number | null;
          currency?: string;
          most_wanted?: boolean;
          url?: string | null;
          image_url?: string | null;
          get_by_date?: string | null;
          get_by_label?: string | null;
          quantity?: number;
          category?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "items_wishlist_id_fkey";
            columns: ["wishlist_id"];
            isOneToOne: false;
            referencedRelation: "wishlists";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "items_added_by_user_id_fkey";
            columns: ["added_by_user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          }
        ];
      };
      gift_preferences: {
        Row: {
          id: string;
          user_id: string;
          kind: "favourite" | "avoid";
          name: string;
          created_at: string;
        };
        Insert: {
          user_id: string;
          kind: "favourite" | "avoid";
          name: string;
        };
        Update: Record<string, never>;
        Relationships: [
          {
            foreignKeyName: "gift_preferences_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          }
        ];
      };
      claims: {
        Row: {
          id: string;
          item_id: string;
          claimed_by_user_id: string;
          quantity_claimed: number;
          notes: string | null;
          is_purchased: boolean;
          /** The item as the giver last saw it */
          seen_item: ItemSnapshot | null;
          purchased_at: string | null;
          claimed_at: string;
          updated_at: string;
        };
        Insert: {
          item_id: string;
          claimed_by_user_id: string;
          quantity_claimed?: number;
          notes?: string | null;
          is_purchased?: boolean;
        };
        Update: {
          quantity_claimed?: number;
          notes?: string | null;
          is_purchased?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "claims_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "claims_claimed_by_user_id_fkey";
            columns: ["claimed_by_user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          }
        ];
      };
      email_preferences: {
        Row: {
          user_id: string;
          changes: boolean;
          reminders: boolean;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      gift_notices: {
        Row: {
          id: string;
          user_id: string;
          item_name: string;
          person_name: string;
          /** removed_from_group, group_deleted or list_unshared. Null on notices from before emails existed. */
          reason: string | null;
          /** The group or list it happened to */
          place: string | null;
          created_at: string;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_group_member: { Args: { p_group_id: string }; Returns: boolean };
      item_is_bought: { Args: { p_item_id: string; p_more_than?: number }; Returns: boolean };
      set_item_received: { Args: { p_item_id: string; p_received: boolean }; Returns: undefined };
      acknowledge_item_changes: { Args: { p_claim_id: string }; Returns: undefined };
      gifts_lost_by_leaving: {
        Args: { p_group_id: string };
        Returns: { claim_id: string; item_name: string; person_name: string; is_purchased: boolean }[];
      };
      set_email_preferences: { Args: { p_changes: boolean; p_reminders: boolean }; Returns: undefined };
      /** Service role only, like the two below. Returns DueEmail[] (lib/email/notifications.ts). */
      take_due_emails: { Args: { p_limit?: number }; Returns: unknown };
      mark_email_sent: { Args: { p_id: string }; Returns: undefined };
      unsubscribe_from_emails: { Args: { p_token: string; p_topic: string }; Returns: boolean };
      wishlist_has_bought_items: { Args: { p_wishlist_id: string }; Returns: boolean };
      delete_wishlist: { Args: { p_wishlist_id: string }; Returns: undefined };
      leave_group: { Args: { p_group_id: string; p_free_claim_ids?: string[] }; Returns: undefined };
      my_gifts: { Args: Record<string, never>; Returns: MyGift[] };
      claim_favourite: { Args: { p_favourite_id: string; p_wishlist_id: string }; Returns: undefined };
      give_secret_gift: { Args: { p_claim_id: string }; Returns: undefined };
      remove_item: { Args: { p_item_id: string }; Returns: undefined };
      delete_group: { Args: { p_group_id: string }; Returns: void };
      reset_invite_code: { Args: { p_group_id: string }; Returns: string };
      can_act_as: { Args: { p_target_user_id: string; p_acting_user_id: string }; Returns: boolean };
      can_manage_wishlist: { Args: { p_wishlist_id: string; p_acting_user_id: string }; Returns: boolean };
    };
  };
}

// Convenience shorthand types
export type GiftPreference = Database["public"]["Tables"]["gift_preferences"]["Row"];
export type User = Database["public"]["Tables"]["users"]["Row"];
export type Group = Database["public"]["Tables"]["groups"]["Row"];
export type GroupMember = Database["public"]["Tables"]["group_members"]["Row"];
export type Wishlist = Database["public"]["Tables"]["wishlists"]["Row"];
export type WishlistGroup = Database["public"]["Tables"]["wishlist_groups"]["Row"];
export type Item = Database["public"]["Tables"]["items"]["Row"];
export type Claim = Database["public"]["Tables"]["claims"]["Row"];
export type GiftNotice = Database["public"]["Tables"]["gift_notices"]["Row"];

// Enriched types used in the UI
export type GroupWithMembers = Group & {
  group_members: (GroupMember & { users: User })[];
};

export type WishlistWithOwner = Wishlist & { users: User };

export type WishlistWithGroups = Wishlist & {
  wishlist_groups: (WishlistGroup & { groups: Group })[];
};

export type WishlistWithOwnerAndGroups = WishlistWithGroups & {
  users: User;
};

export type ItemWithClaims = Item & {
  claims: (Claim & { users: User })[];
  total_claimed: number;
};

export type ClaimWithUser = Claim & { users: User };
