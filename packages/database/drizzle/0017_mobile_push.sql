CREATE TABLE "mobile_push" (
	"session_id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mobile_push_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "mobile_push" ADD CONSTRAINT "mobile_push_session_id_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."session"("id") ON DELETE cascade ON UPDATE no action;