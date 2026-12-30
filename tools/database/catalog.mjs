// 운영 연결 문자열과 시드 없이 SQL을 재생한다. 앱이 소유한 fare 스키마만 대상으로 한다.
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";

const migrations = new URL("../../supabase/migrations/", import.meta.url);

export async function withSchema(run) {
  const db = new PGlite();
  const files = readdirSync(migrations)
    .filter((n) => n.endsWith(".sql"))
    .sort();
  try {
    await db.exec(
      "create role anon; create role authenticated; create role service_role;",
    );
    for (const file of files) {
      try {
        await db.exec(readFileSync(new URL(file, migrations), "utf8"));
      } catch (error) {
        throw new Error(file + " / " + error.message);
      }
    }
    // SQL 출력이 이전 마이그레이션의 search_path 설정에 좌우되지 않게 한다.
    await db.exec("set search_path = fare,pg_catalog");
    return await run(db, files);
  } finally {
    await db.close();
  }
}

// 스키마를 바꾸지 않고 PostgreSQL 카탈로그에서 표와 관계도를 구성할 값을 수집한다.
export function readCatalog() {
  return withSchema(async (db, files) => {
    const query = async (sql) => (await db.query(sql)).rows;
    const tables = await query(`
    select c.relname as name, c.relrowsecurity as rls,
      array(select r from unnest(array['anon','authenticated','service_role']) as r
        where has_schema_privilege(r,c.relnamespace,'USAGE')
          and has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE')) as direct
    from pg_class c where c.relnamespace='fare'::regnamespace and c.relkind in ('r','p')
    order by 1`);
    const views = await query(`
    select viewname as name, definition from pg_views where schemaname='fare' order by 1`);
    const columns = await query(`
    select c.relname as tbl, a.attname as name, format_type(a.atttypid,a.atttypmod) as type,
      a.attnotnull as required, pg_get_expr(d.adbin,d.adrelid) as initial, a.attidentity as identity
    from pg_attribute a join pg_class c on a.attrelid=c.oid
    left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum
    where c.relnamespace='fare'::regnamespace and c.relkind in ('r','p')
      and a.attnum>0 and not a.attisdropped order by c.relname,a.attnum`);
    const constraints = await query(`
    select c.relname as tbl, k.conname as name, k.contype as kind, pg_get_constraintdef(k.oid) as definition,
      array(select attname::text from unnest(k.conkey) with ordinality as x(num,pos)
       join pg_attribute a on a.attrelid=k.conrelid and a.attnum=x.num order by x.pos) as cols,
      parent.relname as parent,
      array(select attname::text from unnest(k.confkey) with ordinality as x(num,pos)
       join pg_attribute a on a.attrelid=k.confrelid and a.attnum=x.num order by x.pos) as targets
    from pg_constraint k join pg_class c on c.oid=k.conrelid left join pg_class parent on parent.oid=k.confrelid
    where c.relnamespace='fare'::regnamespace and k.contype in ('p','f','c','u','x')
    order by c.relname,k.contype,k.conname`);
    const indexes = await query(`
    select c.relname as tbl, i.relname as name, pg_get_indexdef(i.oid) as definition
    from pg_index x join pg_class c on c.oid=x.indrelid join pg_class i on i.oid=x.indexrelid
    where c.relnamespace='fare'::regnamespace and not exists (
      select from pg_constraint k where k.conindid=i.oid and k.contype in ('p','u','x'))
    order by 1,2`);
    const triggers = await query(`
    select c.relname as tbl,t.tgname as name,pg_get_triggerdef(t.oid) as definition
    from pg_trigger t join pg_class c on c.oid=t.tgrelid
    where c.relnamespace='fare'::regnamespace and not t.tgisinternal order by 1,2`);
    const api = await query(`
    select p.proname as name,p.prosecdef as definer,
      has_function_privilege('anon',p.oid,'execute') as anon,
      has_function_privilege('authenticated',p.oid,'execute') as authenticated,
      has_function_privilege('service_role',p.oid,'execute') as service
    from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'fare%' order by 1`);
    return {
      files,
      tables,
      views,
      columns,
      constraints,
      indexes,
      triggers,
      api,
    };
  });
}
