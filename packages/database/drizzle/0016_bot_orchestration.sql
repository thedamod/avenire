CREATE TABLE "bot_run" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"bot_id" text NOT NULL,
	"thread_id" text NOT NULL,
	"parent_run_id" text,
	"command_id" text NOT NULL,
	"input" jsonb NOT NULL,
	"status" text NOT NULL,
	"results" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"result" text,
	"waiting_for_message_id" text,
	"cancel_requested" boolean DEFAULT false NOT NULL,
	"lease" text,
	"lease_expires_at" timestamp with time zone,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"queued_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bot_run_event" (
	"run_id" text NOT NULL,
	"seq" integer NOT NULL,
	"event" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bot_run_event_run_id_seq_pk" PRIMARY KEY("run_id","seq")
);
--> statement-breakpoint
ALTER TABLE "cloud_run" ADD COLUMN "bot_id" text DEFAULT 'ava' NOT NULL;--> statement-breakpoint
ALTER TABLE "cloud_task" ADD COLUMN "bot_id" text DEFAULT 'ava' NOT NULL;--> statement-breakpoint
ALTER TABLE "ruth_thread" ADD COLUMN "bot_id" text DEFAULT 'ava' NOT NULL;--> statement-breakpoint
ALTER TABLE "bot_run" ADD CONSTRAINT "bot_run_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bot_run" ADD CONSTRAINT "bot_run_thread_id_ruth_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."ruth_thread"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bot_run" ADD CONSTRAINT "bot_run_parent_run_id_bot_run_id_fk" FOREIGN KEY ("parent_run_id") REFERENCES "public"."bot_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bot_run_event" ADD CONSTRAINT "bot_run_event_run_id_bot_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."bot_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bot_run_command_idx" ON "bot_run" USING btree ("user_id","command_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bot_run_active_bot_idx" ON "bot_run" USING btree ("user_id","bot_id") WHERE "bot_run"."status" = 'running';--> statement-breakpoint
CREATE INDEX "bot_run_queue_idx" ON "bot_run" USING btree ("status","queued_at","id");--> statement-breakpoint
CREATE INDEX "bot_run_active_lease_idx" ON "bot_run" USING btree ("lease_expires_at") WHERE "bot_run"."status" = 'running';--> statement-breakpoint
CREATE INDEX "bot_run_bot_history_idx" ON "bot_run" USING btree ("user_id","bot_id","requested_at","id");--> statement-breakpoint
CREATE INDEX "bot_run_parent_idx" ON "bot_run" USING btree ("parent_run_id");