CREATE TYPE "public"."audit_status" AS ENUM('queued', 'running', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."finding_category" AS ENUM('a11y', 'vitals', 'layout', 'assets', 'seo');--> statement-breakpoint
CREATE TYPE "public"."finding_severity" AS ENUM('critical', 'serious', 'moderate', 'minor');--> statement-breakpoint
CREATE TYPE "public"."finding_viewport" AS ENUM('desktop', 'mobile');--> statement-breakpoint
CREATE TABLE "audits" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"site_id" uuid NOT NULL,
	"target_url" text NOT NULL,
	"final_url" text,
	"status" "audit_status" DEFAULT 'queued' NOT NULL,
	"error_code" text,
	"overall_score" integer,
	"a11y_score" integer,
	"vitals_score" integer,
	"layout_score" integer,
	"assets_score" integer,
	"seo_score" integer,
	"desktop_metrics_json" jsonb,
	"mobile_metrics_json" jsonb,
	"desktop_screenshot_key" text,
	"mobile_screenshot_key" text,
	"duration_ms" integer,
	"engine_version" text,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audits_slug_unique" UNIQUE("slug"),
	CONSTRAINT "audit_score_range" CHECK (
    ("audits"."overall_score" between 0 and 100) and
    ("audits"."a11y_score" between 0 and 100) and
    ("audits"."vitals_score" between 0 and 100) and
    ("audits"."layout_score" between 0 and 100) and
    ("audits"."assets_score" between 0 and 100) and
    ("audits"."seo_score" between 0 and 100)
  ),
	CONSTRAINT "audit_duration_nonnegative" CHECK ("audits"."duration_ms" >= 0),
	CONSTRAINT "audit_completed_payload" CHECK (
    "audits"."status" <> 'completed' or (
      "audits"."final_url" is not null and "audits"."error_code" is null and
      "audits"."overall_score" is not null and "audits"."a11y_score" is not null and
      "audits"."vitals_score" is not null and "audits"."layout_score" is not null and
      "audits"."assets_score" is not null and "audits"."seo_score" is not null and
      "audits"."desktop_metrics_json" is not null and "audits"."mobile_metrics_json" is not null and
      "audits"."desktop_screenshot_key" is not null and "audits"."mobile_screenshot_key" is not null and
      "audits"."duration_ms" is not null and "audits"."engine_version" is not null
    )
  ),
	CONSTRAINT "audit_failed_error" CHECK ("audits"."status" <> 'failed' or "audits"."error_code" is not null),
	CONSTRAINT "audit_desktop_storage_key" CHECK (
    "audits"."desktop_screenshot_key" ~ '^[a-zA-Z0-9/_-]+[.]webp$'
    and length("audits"."desktop_screenshot_key") <= 512
  ),
	CONSTRAINT "audit_mobile_storage_key" CHECK (
    "audits"."mobile_screenshot_key" ~ '^[a-zA-Z0-9/_-]+[.]webp$'
    and length("audits"."mobile_screenshot_key") <= 512
  )
);
--> statement-breakpoint
CREATE TABLE "findings" (
	"audit_id" uuid NOT NULL,
	"id" text NOT NULL,
	"viewport" "finding_viewport" NOT NULL,
	"category" "finding_category" NOT NULL,
	"severity" "finding_severity" NOT NULL,
	"rule_id" text NOT NULL,
	"wcag_criteria" jsonb NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"selector" text,
	"html_snippet" text,
	"bbox_json" jsonb,
	"patch_diff" text,
	"impact_points" integer NOT NULL,
	"fingerprint" text NOT NULL,
	CONSTRAINT "findings_audit_id_id_pk" PRIMARY KEY("audit_id","id"),
	CONSTRAINT "finding_impact_nonnegative" CHECK ("findings"."impact_points" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sites" (
	"id" uuid PRIMARY KEY NOT NULL,
	"normalized_host" text NOT NULL,
	"normalized_url" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_audited_at" timestamp with time zone,
	CONSTRAINT "sites_normalized_url_unique" UNIQUE("normalized_url")
);
--> statement-breakpoint
ALTER TABLE "audits" ADD CONSTRAINT "audits_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "findings" ADD CONSTRAINT "findings_audit_id_audits_id_fk" FOREIGN KEY ("audit_id") REFERENCES "public"."audits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audits_site_created_idx" ON "audits" USING btree ("site_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "findings_audit_idx" ON "findings" USING btree ("audit_id");