import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";

export async function GET() {
  // Explicit column list, not select * — the list view never needs
  // api_key (only the per-site detail page does, to show the install
  // snippet), and returning it here meant anyone who could call this
  // endpoint could harvest every site's ingest key.
  const res = await pool.query(
    "select id, domain, status, gtm_container_id, ga4_measurement_id, synthetic_url, created_at from sites order by created_at desc"
  );
  return NextResponse.json({ sites: res.rows });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  if (!body.domain) return NextResponse.json({ error: "domain required" }, { status: 400 });

  const res = await pool.query(
    `insert into sites (domain, gtm_container_id, ga4_measurement_id) values ($1,$2,$3) returning *`,
    [body.domain, body.gtm_container_id || null, body.ga4_measurement_id || null]
  );
  return NextResponse.json({ site: res.rows[0] });
}
