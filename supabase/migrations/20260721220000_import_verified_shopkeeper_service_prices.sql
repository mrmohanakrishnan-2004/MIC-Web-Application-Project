-- MIC Laundry Management System
-- Urgent controlled price import for Shopkeeper testing.
--
-- Source: verified business price list supplied as "garment_price_list(1).pdf"
-- in the task brief. The PDF/source file itself was not present in the local
-- workspace at migration creation time, so the verified values are embedded
-- below exactly from the supplied brief.
--
-- Scope:
-- - Populate public.service_prices for every active branch.
-- - Services imported: Ironing, Wash & Iron, Saree Prepleating, Dry Cleaning.
-- - Do not import Stain Removal prices.
-- - Do not create branches, services, garment_items, or service_prices.
-- - Safe to rerun using ON CONFLICT (branch_id, garment_item_id, service_id).

begin;

create temporary table tmp_mic_price_source (
  service_key text not null,
  service_label text not null,
  category text not null,
  source_item_name text not null,
  price numeric(10, 2) not null,
  excluded_reason text
) on commit drop;

insert into tmp_mic_price_source(service_key, service_label, category, source_item_name, price, excluded_reason)
values
-- IRONING — MEN
('ironing','Ironing','men','BIG SHIRT',15,null),
('ironing','Ironing','men','BIG PANT',15,null),
('ironing','Ironing','men','STARCH PANT',30,null),
('ironing','Ironing','men','STARCH SHIRT',30,null),
('ironing','Ironing','men','NEW SHIRT',20,null),
('ironing','Ironing','men','NEW PANT',20,null),
('ironing','Ironing','men','STARCH VESTI',50,null),
('ironing','Ironing','men','SHIRT',15,null),
('ironing','Ironing','men','PANT',15,null),
('ironing','Ironing','men','JEANS',15,null),
('ironing','Ironing','men','T.SHIRT',15,null),
('ironing','Ironing','men','SHORTS',15,null),
('ironing','Ironing','men','TROUSERS',15,null),
('ironing','Ironing','men','VESTI',20,null),
('ironing','Ironing','men','PATTU VESTI',30,null),
('ironing','Ironing','men','ANGOSTHARAM',15,null),
('ironing','Ironing','men','KURTHA',15,null),
('ironing','Ironing','men','LUNGI',15,null),
('ironing','Ironing','men','WAIST COAT',50,null),
('ironing','Ironing','men','COAT',70,null),
('ironing','Ironing','men','JACKET',50,null),
('ironing','Ironing','men','SHERWANI',50,null),
('ironing','Ironing','men','SAFARI',50,null),
('ironing','Ironing','men','TRACKS',15,null),
('ironing','Ironing','men','JERKIN',30,null),
('ironing','Ironing','men','INNER WEARS',15,null),
-- IRONING — WOMEN
('ironing','Ironing','women','PRE-PLEATING',350,null),
('ironing','Ironing','women','TOPS',15,null),
('ironing','Ironing','women','T.SHIRT',15,null),
('ironing','Ironing','women','PANT',15,null),
('ironing','Ironing','women','JEANS',15,null),
('ironing','Ironing','women','SHORTS',15,null),
('ironing','Ironing','women','PYJAMA',15,null),
('ironing','Ironing','women','KURTHI',20,null),
('ironing','Ironing','women','SALWAR TOP',15,null),
('ironing','Ironing','women','SALWAR BOTTOM',15,null),
('ironing','Ironing','women','LEGGINS',15,null),
('ironing','Ironing','women','DUPATTA',15,null),
('ironing','Ironing','women','TRACK PANT',15,null),
('ironing','Ironing','women','SKIRT',25,null),
('ironing','Ironing','women','SAREE',40,null),
('ironing','Ironing','women','SILK SAREE',40,null),
('ironing','Ironing','women','BLOUSE',12,null),
('ironing','Ironing','women','GOWN',50,null),
('ironing','Ironing','women','LONG TOPSS',25,null),
('ironing','Ironing','women','GAGRA CHOLI',150,null),
('ironing','Ironing','women','SAREE STARCH',60,null),
('ironing','Ironing','women','SAREE ROLL POLISH',100,null),
('ironing','Ironing','women','INNER WEARS',10,null),
-- IRONING — KIDS
('ironing','Ironing','kids','PANT',12,null),
('ironing','Ironing','kids','SHIRT',12,null),
('ironing','Ironing','kids','SHORTS',12,null),
('ironing','Ironing','kids','JEANS',12,null),
('ironing','Ironing','kids','T.SHIRTS',12,null),
('ironing','Ironing','kids','WAIST COAT',20,null),
('ironing','Ironing','kids','SKIRT',20,null),
('ironing','Ironing','kids','COAT',50,null),
('ironing','Ironing','kids','JACKET',25,null),
('ironing','Ironing','kids','DUPATTA',12,null),
('ironing','Ironing','kids','FROCK',25,null),
('ironing','Ironing','kids','KURTHA',20,null),
('ironing','Ironing','kids','TOPS',12,null),
('ironing','Ironing','kids','BOTTOM',12,null),
-- IRONING — HOUSEHOLD
('ironing','Ironing','household','BIG SHIRT',15,null),
('ironing','Ironing','household','SINGLE BEDSHEET',25,null),
('ironing','Ironing','household','DOUBLE BEDSHEET',30,null),
('ironing','Ironing','household','PILLOW COVER',12,null),
('ironing','Ironing','household','CUSHION COVER',12,null),
('ironing','Ironing','household','CURTAIN',50,null),
('ironing','Ironing','household','TABLE CLOTH',12,null),
('ironing','Ironing','household','BATH TOWEL',12,null),
('ironing','Ironing','household','TURKEY TOWEL',12,null),
('ironing','Ironing','household','FLOOR MAT',12,null),
('ironing','Ironing','household','SINGLE QUILT',40,null),
('ironing','Ironing','household','DOUBLE QUILT',50,null),
('ironing','Ironing','household','KERCHIEF',12,null),
-- WASH & IRON — MEN
('wash_iron','Wash & Iron','men','BANIYAN',30,null),
('wash_iron','Wash & Iron','men','STARCH PANT',80,null),
('wash_iron','Wash & Iron','men','STARCH VESTI',100,null),
('wash_iron','Wash & Iron','men','STARCH SHIRT',80,null),
('wash_iron','Wash & Iron','men','DYEING SHIRT',250,null),
('wash_iron','Wash & Iron','men','DYEING PANT',250,null),
('wash_iron','Wash & Iron','men','SOCKS',30,null),
('wash_iron','Wash & Iron','men','BLEACH SHIRT',50,null),
('wash_iron','Wash & Iron','men','BLEACH VESTI',80,null),
('wash_iron','Wash & Iron','men','SHIRT',40,null),
('wash_iron','Wash & Iron','men','PANT',40,null),
('wash_iron','Wash & Iron','men','JEANS',50,null),
('wash_iron','Wash & Iron','men','T.SHIRT',40,null),
('wash_iron','Wash & Iron','men','SHORTS',40,null),
('wash_iron','Wash & Iron','men','TROUSERS',40,null),
('wash_iron','Wash & Iron','men','VESTI',60,null),
('wash_iron','Wash & Iron','men','PATTU VESTI',80,null),
('wash_iron','Wash & Iron','men','ANGOSTHARAM',40,null),
('wash_iron','Wash & Iron','men','KURTHA',50,null),
('wash_iron','Wash & Iron','men','LUNGI',60,null),
('wash_iron','Wash & Iron','men','WAIST COAT',150,null),
('wash_iron','Wash & Iron','men','COAT',250,null),
('wash_iron','Wash & Iron','men','JACKET',200,null),
('wash_iron','Wash & Iron','men','SHERWANI',150,null),
('wash_iron','Wash & Iron','men','SAFARI',250,null),
('wash_iron','Wash & Iron','men','TRACKS',40,null),
('wash_iron','Wash & Iron','men','JERKIN',250,null),
('wash_iron','Wash & Iron','men','INNER WEARS',30,null),
-- WASH & IRON — WOMEN
('wash_iron','Wash & Iron','women','SAREE ROLL POLISH',80,'excluded: duplicate conflicting Wash & Iron Women SAREE ROLL POLISH price also listed as 60'),
('wash_iron','Wash & Iron','women','BHARADHANATIYA DRESS',0,'excluded: zero-price row requires business confirmation'),
('wash_iron','Wash & Iron','women','T.SHIRT',40,null),
('wash_iron','Wash & Iron','women','PANT',40,null),
('wash_iron','Wash & Iron','women','JEANS',50,null),
('wash_iron','Wash & Iron','women','SHORTS',40,null),
('wash_iron','Wash & Iron','women','PYJAMA',40,null),
('wash_iron','Wash & Iron','women','KURTHI',50,null),
('wash_iron','Wash & Iron','women','SALWAR TOP',40,null),
('wash_iron','Wash & Iron','women','SALWAR BOTTOM',40,null),
('wash_iron','Wash & Iron','women','LEGGINS',40,null),
('wash_iron','Wash & Iron','women','DUPATTA',40,null),
('wash_iron','Wash & Iron','women','TRACK PANT',40,null),
('wash_iron','Wash & Iron','women','SKIRT',70,null),
('wash_iron','Wash & Iron','women','SAREE',150,null),
('wash_iron','Wash & Iron','women','SILK SAREE',200,null),
('wash_iron','Wash & Iron','women','BLOUSE',30,null),
('wash_iron','Wash & Iron','women','GOWN',80,null),
('wash_iron','Wash & Iron','women','LONG TOPSS',70,null),
('wash_iron','Wash & Iron','women','GAGRA CHOLI',150,null),
('wash_iron','Wash & Iron','women','SAREE STARCH',200,null),
('wash_iron','Wash & Iron','women','SAREE ROLL POLISH',60,'excluded: duplicate conflicting Wash & Iron Women SAREE ROLL POLISH price also listed as 80'),
('wash_iron','Wash & Iron','women','INNER WEARS',30,null),
('wash_iron','Wash & Iron','women','TOPS',40,null),
-- WASH & IRON — KIDS
('wash_iron','Wash & Iron','kids','BHARATHA NATYA DRESS',200,null),
('wash_iron','Wash & Iron','kids','BHARADA NATYA DRESS',200,null),
('wash_iron','Wash & Iron','kids','PANT',30,null),
('wash_iron','Wash & Iron','kids','SHIRT',30,null),
('wash_iron','Wash & Iron','kids','SHORTS',30,null),
('wash_iron','Wash & Iron','kids','JEANS',30,null),
('wash_iron','Wash & Iron','kids','T.SHIRTS',30,null),
('wash_iron','Wash & Iron','kids','WAIST COAT',50,null),
('wash_iron','Wash & Iron','kids','SKIRT',40,null),
('wash_iron','Wash & Iron','kids','COAT',60,null),
('wash_iron','Wash & Iron','kids','JACKET',50,null),
('wash_iron','Wash & Iron','kids','DUPATTA',20,null),
('wash_iron','Wash & Iron','kids','FROCK',50,null),
('wash_iron','Wash & Iron','kids','KURTHA',30,null),
('wash_iron','Wash & Iron','kids','TOPS',30,null),
('wash_iron','Wash & Iron','kids','BOTTOM',30,null),
-- WASH & IRON — HOUSEHOLD
('wash_iron','Wash & Iron','household','SINGLE BEDSHEET',100,null),
('wash_iron','Wash & Iron','household','DOUBLE BEDSHEET',150,null),
('wash_iron','Wash & Iron','household','PILLOW COVER',40,null),
('wash_iron','Wash & Iron','household','CUSHION COVER',40,null),
('wash_iron','Wash & Iron','household','CURTAIN',100,null),
('wash_iron','Wash & Iron','household','TABLE CLOTH',30,null),
('wash_iron','Wash & Iron','household','BATH TOWEL',30,null),
('wash_iron','Wash & Iron','household','TURKEY TOWEL',40,null),
('wash_iron','Wash & Iron','household','FLOOR MAT',30,null),
('wash_iron','Wash & Iron','household','SINGLE QUILT',250,null),
('wash_iron','Wash & Iron','household','DOUBLE QUILT',450,null),
('wash_iron','Wash & Iron','household','KERCHIEF',20,null),
-- DRY CLEANING — MEN
('dry_cleaning','Dry Cleaning','men','SHIRT',70,null),
('dry_cleaning','Dry Cleaning','men','PANT',70,null),
('dry_cleaning','Dry Cleaning','men','JEANS',100,null),
('dry_cleaning','Dry Cleaning','men','T.SHIRT',70,null),
('dry_cleaning','Dry Cleaning','men','SHORTS',70,null),
('dry_cleaning','Dry Cleaning','men','TROUSERS',70,null),
('dry_cleaning','Dry Cleaning','men','VESTI',100,null),
('dry_cleaning','Dry Cleaning','men','PATTU VESTI',150,null),
('dry_cleaning','Dry Cleaning','men','ANGOSTHARAM',60,null),
('dry_cleaning','Dry Cleaning','men','KURTHA',85,null),
('dry_cleaning','Dry Cleaning','men','LUNGI',80,null),
('dry_cleaning','Dry Cleaning','men','WAIST COAT',150,null),
('dry_cleaning','Dry Cleaning','men','COAT',250,null),
('dry_cleaning','Dry Cleaning','men','JACKET',150,null),
('dry_cleaning','Dry Cleaning','men','SHERWANI',150,null),
('dry_cleaning','Dry Cleaning','men','SAFARI',150,null),
('dry_cleaning','Dry Cleaning','men','TRACKS',70,null),
('dry_cleaning','Dry Cleaning','men','JERKIN',350,null),
('dry_cleaning','Dry Cleaning','men','INNER WEARS',30,null),
-- DRY CLEANING — WOMEN
('dry_cleaning','Dry Cleaning','women','TOPS',70,null),
('dry_cleaning','Dry Cleaning','women','T.SHIRT',70,null),
('dry_cleaning','Dry Cleaning','women','PANT',100,null),
('dry_cleaning','Dry Cleaning','women','JEANS',100,null),
('dry_cleaning','Dry Cleaning','women','SHORTS',70,null),
('dry_cleaning','Dry Cleaning','women','PYJAMA',70,null),
('dry_cleaning','Dry Cleaning','women','KURTHI',100,null),
('dry_cleaning','Dry Cleaning','women','SALWAR TOP',70,null),
('dry_cleaning','Dry Cleaning','women','SALWAR BOTTOM',70,null),
('dry_cleaning','Dry Cleaning','women','LEGGINS',70,null),
('dry_cleaning','Dry Cleaning','women','DUPATTA',50,null),
('dry_cleaning','Dry Cleaning','women','TRACK PANT',70,null),
('dry_cleaning','Dry Cleaning','women','SKIRT',100,null),
('dry_cleaning','Dry Cleaning','women','SAREE',250,null),
('dry_cleaning','Dry Cleaning','women','SILK SAREE',250,null),
('dry_cleaning','Dry Cleaning','women','BLOUSE',40,null),
('dry_cleaning','Dry Cleaning','women','GOWN',250,null),
('dry_cleaning','Dry Cleaning','women','LONG TOPSS',150,null),
('dry_cleaning','Dry Cleaning','women','GAGRA CHOLI',250,null),
('dry_cleaning','Dry Cleaning','women','SAREE STARCH',80,null),
('dry_cleaning','Dry Cleaning','women','SAREE ROLL POLISH',80,null),
('dry_cleaning','Dry Cleaning','women','INNER WEARS',30,null),
-- DRY CLEANING — KIDS
('dry_cleaning','Dry Cleaning','kids','PANT',60,null),
('dry_cleaning','Dry Cleaning','kids','SHIRT',60,null),
('dry_cleaning','Dry Cleaning','kids','SHORTS',60,null),
('dry_cleaning','Dry Cleaning','kids','JEANS',60,null),
('dry_cleaning','Dry Cleaning','kids','T.SHIRTS',60,null),
('dry_cleaning','Dry Cleaning','kids','WAIST COAT',100,null),
('dry_cleaning','Dry Cleaning','kids','SKIRT',80,null),
('dry_cleaning','Dry Cleaning','kids','COAT',150,null),
('dry_cleaning','Dry Cleaning','kids','JACKET',100,null),
('dry_cleaning','Dry Cleaning','kids','DUPATTA',50,null),
('dry_cleaning','Dry Cleaning','kids','FROCK',150,null),
('dry_cleaning','Dry Cleaning','kids','KURTHA',70,null),
('dry_cleaning','Dry Cleaning','kids','TOPS',50,null),
('dry_cleaning','Dry Cleaning','kids','BOTTOM',50,null),
-- DRY CLEANING — HOUSEHOLD
('dry_cleaning','Dry Cleaning','household','SINGLE BEDSHEET',150,null),
('dry_cleaning','Dry Cleaning','household','DOUBLE BEDSHEET',250,null),
('dry_cleaning','Dry Cleaning','household','PILLOW COVER',30,null),
('dry_cleaning','Dry Cleaning','household','CUSHION COVER',40,null),
('dry_cleaning','Dry Cleaning','household','SINGLE QUILT',250,null),
('dry_cleaning','Dry Cleaning','household','DOUBLE QUILT',400,null),
('dry_cleaning','Dry Cleaning','household','CURTAIN',0,'excluded: zero-price Dry Cleaning household row requires business confirmation'),
('dry_cleaning','Dry Cleaning','household','TABLE CLOTH',0,'excluded: zero-price Dry Cleaning household row requires business confirmation'),
('dry_cleaning','Dry Cleaning','household','BATH TOWEL',0,'excluded: zero-price Dry Cleaning household row requires business confirmation'),
('dry_cleaning','Dry Cleaning','household','TURKEY TOWEL',0,'excluded: zero-price Dry Cleaning household row requires business confirmation'),
('dry_cleaning','Dry Cleaning','household','FLOOR MAT',0,'excluded: zero-price Dry Cleaning household row requires business confirmation'),
('dry_cleaning','Dry Cleaning','household','KERCHIEF',0,'excluded: zero-price Dry Cleaning household row requires business confirmation'),
-- SAREE PREPLEATING — GENERAL
-- The production master data supports category values only. These source
-- garments are customer-facing women's garments, so they are matched in women.
('saree_prepleating','Saree Prepleating','women','SAREE PREPLEATING',350,null),
('saree_prepleating','Saree Prepleating','women','HALF SAREE',300,null);

create temporary table tmp_mic_service_aliases (
  service_key text not null,
  service_label text not null,
  alias text not null
) on commit drop;

insert into tmp_mic_service_aliases(service_key, service_label, alias)
values
('ironing','Ironing','Ironing'),
('ironing','Ironing','IRON'),
('wash_iron','Wash & Iron','Laundry + Ironing'),
('wash_iron','Wash & Iron','LAUNDRY_IRON'),
('saree_prepleating','Saree Prepleating','Saree Pre-Pleating'),
('saree_prepleating','Saree Prepleating','SAREE_PREPLEAT'),
('dry_cleaning','Dry Cleaning','Dry Cleaning'),
('dry_cleaning','Dry Cleaning','DRY_CLEAN');

create temporary table tmp_mic_name_aliases (
  source_norm text not null,
  candidate_norm text not null
) on commit drop;

insert into tmp_mic_name_aliases(source_norm, candidate_norm)
values
('tshirt','tshirt'),
('tshirts','tshirt'),
('innerwears','innerwear'),
('innerwear','innerwears'),
('leggins','leggings'),
('leggings','leggins'),
('longtopss','longtops'),
('longtops','longtopss'),
('kurtha','kurta'),
('kurta','kurtha'),
('prepleating','sareeprepleating'),
('sareeprepleating','prepleating'),
('sareeprepleating','saree');

create temporary table tmp_mic_matched_services as
with normalized_aliases as (
  select
    service_key,
    service_label,
    regexp_replace(lower(btrim(coalesce(alias, ''))), '[^a-z0-9]+', '', 'g') as alias_norm
  from tmp_mic_service_aliases
),
matched as (
  select distinct
    a.service_key,
    a.service_label,
    s.id as service_id,
    s.service_name,
    s.service_code
  from normalized_aliases a
  join public.services s
    on s.is_active = true
   and (
     regexp_replace(lower(btrim(coalesce(s.service_name, ''))), '[^a-z0-9]+', '', 'g') = a.alias_norm
     or regexp_replace(lower(btrim(coalesce(s.service_code, ''))), '[^a-z0-9]+', '', 'g') = a.alias_norm
   )
)
select * from matched;

create temporary table tmp_mic_active_source as
select
  service_key,
  service_label,
  category,
  source_item_name,
  price,
  regexp_replace(lower(btrim(coalesce(source_item_name, ''))), '[^a-z0-9]+', '', 'g') as source_item_norm
from tmp_mic_price_source
where excluded_reason is null;

create temporary table tmp_mic_matched_garments as
with candidates as (
  select
    src.service_key,
    src.service_label,
    src.category,
    src.source_item_name,
    src.price,
    gi.id as garment_item_id,
    gi.item_name,
    gi.item_code,
    gi.category as garment_category
  from tmp_mic_active_source src
  join public.garment_items gi
    on gi.is_active = true
   and gi.category = src.category
   and (
      regexp_replace(lower(btrim(coalesce(gi.item_name, ''))), '[^a-z0-9]+', '', 'g') = src.source_item_norm
      or regexp_replace(lower(btrim(coalesce(gi.item_code, ''))), '[^a-z0-9]+', '', 'g') = src.source_item_norm
      or exists (
        select 1
        from tmp_mic_name_aliases a
        where a.source_norm = src.source_item_norm
          and (
            regexp_replace(lower(btrim(coalesce(gi.item_name, ''))), '[^a-z0-9]+', '', 'g') = a.candidate_norm
            or regexp_replace(lower(btrim(coalesce(gi.item_code, ''))), '[^a-z0-9]+', '', 'g') = a.candidate_norm
          )
      )
   )
)
select * from candidates;

create temporary table tmp_mic_required_core_prices (
  service_key text not null,
  category text not null,
  source_item_name text not null,
  expected_price numeric(10, 2) not null
) on commit drop;

insert into tmp_mic_required_core_prices(service_key, category, source_item_name, expected_price)
values
('ironing','men','SHIRT',15),
('ironing','men','PANT',15),
('ironing','women','SAREE',40),
('ironing','kids','SHIRT',12),
('wash_iron','men','SHIRT',40),
('wash_iron','men','PANT',40),
('wash_iron','men','JEANS',50),
('wash_iron','women','SAREE',150),
('wash_iron','kids','SHIRT',30),
('dry_cleaning','men','SHIRT',70),
('dry_cleaning','men','PANT',70),
('dry_cleaning','women','SAREE',250),
('dry_cleaning','kids','SHIRT',60),
('saree_prepleating','women','SAREE PREPLEATING',350);

-- =========================================================
-- VALIDATION-ONLY RESULT SETS
-- =========================================================

select 'matched services' as validation_section, *
from tmp_mic_matched_services
order by service_key, service_name;

select
  'unmatched/ambiguous services' as validation_section,
  a.service_key,
  max(a.service_label) as service_label,
  count(distinct ms.service_id) as matched_service_count,
  jsonb_agg(
    jsonb_build_object('service_id', ms.service_id, 'service_name', ms.service_name, 'service_code', ms.service_code)
  ) filter (where ms.service_id is not null) as matched_rows
from (select distinct service_key, service_label from tmp_mic_service_aliases) a
left join tmp_mic_matched_services ms on ms.service_key = a.service_key
group by a.service_key
having count(distinct ms.service_id) <> 1
order by a.service_key;

select 'matched garments' as validation_section, service_key, category, source_item_name, price, garment_item_id, item_name, item_code
from tmp_mic_matched_garments
order by service_key, category, source_item_name;

select 'unmatched garments' as validation_section, src.service_key, src.category, src.source_item_name, src.price
from tmp_mic_active_source src
left join tmp_mic_matched_garments mg
  on mg.service_key = src.service_key
 and mg.category = src.category
 and mg.source_item_name = src.source_item_name
 and mg.price = src.price
where mg.garment_item_id is null
order by src.service_key, src.category, src.source_item_name;

select
  'required core match status' as validation_section,
  rc.service_key,
  rc.category,
  rc.source_item_name,
  rc.expected_price,
  mg.garment_item_id,
  mg.item_name,
  mg.item_code,
  case when mg.garment_item_id is null then false else true end as matched
from tmp_mic_required_core_prices rc
left join tmp_mic_matched_garments mg
  on mg.service_key = rc.service_key
 and mg.category = rc.category
 and mg.source_item_name = rc.source_item_name
 and mg.price = rc.expected_price
order by rc.service_key, rc.category, rc.source_item_name;

select
  'ambiguous garment matches' as validation_section,
  service_key,
  category,
  source_item_name,
  price,
  count(distinct garment_item_id) as matched_garment_count,
  jsonb_agg(
    distinct jsonb_build_object('garment_item_id', garment_item_id, 'item_name', item_name, 'item_code', item_code)
  ) as matched_rows
from tmp_mic_matched_garments
group by service_key, category, source_item_name, price
having count(distinct garment_item_id) <> 1
order by service_key, category, source_item_name;

select
  'duplicate normalized source rows' as validation_section,
  service_key,
  category,
  source_item_norm,
  count(*) as row_count,
  array_agg(source_item_name order by source_item_name) as source_names,
  array_agg(price order by price) as prices
from tmp_mic_active_source
group by service_key, category, source_item_norm
having count(*) > 1
order by service_key, category, source_item_norm;

select
  'conflicting prices for same service/category/garment' as validation_section,
  service_key,
  category,
  source_item_norm,
  array_agg(distinct source_item_name order by source_item_name) as source_names,
  array_agg(distinct price order by price) as conflicting_prices
from tmp_mic_active_source
group by service_key, category, source_item_norm
having count(distinct price) > 1
order by service_key, category, source_item_norm;

select 'zero-price rows excluded' as validation_section, service_key, category, source_item_name, price, excluded_reason
from tmp_mic_price_source
where price = 0
order by service_key, category, source_item_name;

select 'explicitly excluded rows' as validation_section, service_key, category, source_item_name, price, excluded_reason
from tmp_mic_price_source
where excluded_reason is not null
order by service_key, category, source_item_name, price;

select count(*) as active_branch_count
from public.branches
where is_active = true;

select
  count(*) as expected_service_prices_rows
from public.branches b
cross join tmp_mic_active_source src
join tmp_mic_matched_services ms on ms.service_key = src.service_key
join tmp_mic_matched_garments mg
  on mg.service_key = src.service_key
 and mg.category = src.category
 and mg.source_item_name = src.source_item_name
 and mg.price = src.price
where b.is_active = true;

-- =========================================================
-- ABORT CONDITIONS
-- =========================================================

do $$
declare
  v_bad_services integer;
  v_missing_core_garments integer;
  v_ambiguous_garments integer;
  v_duplicate_active_source integer;
  v_conflicting_active_source integer;
begin
  select count(*)
  into v_bad_services
  from (
    select a.service_key
    from (select distinct service_key from tmp_mic_service_aliases) a
    left join tmp_mic_matched_services ms on ms.service_key = a.service_key
    group by a.service_key
    having count(distinct ms.service_id) <> 1
  ) x;

  select count(*)
  into v_missing_core_garments
  from tmp_mic_required_core_prices rc
  where not exists (
    select 1
    from tmp_mic_matched_garments mg
    where mg.service_key = rc.service_key
      and mg.category = rc.category
      and mg.source_item_name = rc.source_item_name
      and mg.price = rc.expected_price
  );

  select count(*)
  into v_ambiguous_garments
  from (
    select service_key, category, source_item_name, price
    from tmp_mic_matched_garments
    group by service_key, category, source_item_name, price
    having count(distinct garment_item_id) <> 1
  ) x;

  select count(*)
  into v_duplicate_active_source
  from (
    select service_key, category, source_item_norm
    from tmp_mic_active_source
    group by service_key, category, source_item_norm
    having count(*) > 1
  ) x;

  select count(*)
  into v_conflicting_active_source
  from (
    select service_key, category, source_item_norm
    from tmp_mic_active_source
    group by service_key, category, source_item_norm
    having count(distinct price) > 1
  ) x;

  if v_bad_services > 0 then
    raise exception 'price import aborted: missing or ambiguous required service matches';
  end if;

  if v_missing_core_garments > 0 then
    raise exception 'price import aborted: one or more required core garment prices did not match active garment_items';
  end if;

  if v_ambiguous_garments > 0 then
    raise exception 'price import aborted: one or more source garments matched multiple garment_items';
  end if;

  if v_duplicate_active_source > 0 then
    raise exception 'price import aborted: duplicate active source rows detected';
  end if;

  if v_conflicting_active_source > 0 then
    raise exception 'price import aborted: conflicting active source prices detected';
  end if;
end $$;

-- =========================================================
-- IMPORT SECTION
-- =========================================================

create temporary table tmp_mic_import_results (
  branch_id uuid,
  garment_item_id uuid,
  service_id uuid,
  inserted boolean
) on commit drop;

with import_rows as (
  select
    b.id as branch_id,
    mg.garment_item_id,
    ms.service_id,
    src.price
  from public.branches b
  cross join tmp_mic_active_source src
  join tmp_mic_matched_services ms on ms.service_key = src.service_key
  join tmp_mic_matched_garments mg
    on mg.service_key = src.service_key
   and mg.category = src.category
   and mg.source_item_name = src.source_item_name
   and mg.price = src.price
  where b.is_active = true
),
upserted as (
  insert into public.service_prices (
    branch_id,
    garment_item_id,
    service_id,
    price,
    is_active,
    updated_at
  )
  select
    branch_id,
    garment_item_id,
    service_id,
    price,
    true,
    now()
  from import_rows
  on conflict (branch_id, garment_item_id, service_id)
  do update set
    price = excluded.price,
    is_active = true,
    updated_at = now()
  returning branch_id, garment_item_id, service_id, (xmax = 0) as inserted
)
insert into tmp_mic_import_results(branch_id, garment_item_id, service_id, inserted)
select branch_id, garment_item_id, service_id, inserted
from upserted;

select
  count(*) filter (where inserted) as inserted_rows,
  count(*) filter (where not inserted) as updated_rows,
  count(*) as total_upserted_rows
from tmp_mic_import_results;

-- =========================================================
-- FINAL VERIFICATION
-- =========================================================

select
  b.branch_name,
  s.service_name,
  count(*) as price_count
from public.service_prices sp
join public.branches b on b.id = sp.branch_id
join public.services s on s.id = sp.service_id
where sp.is_active = true
group by b.branch_name, s.service_name
order by b.branch_name, s.service_name;

select
  b.branch_name,
  s.service_name,
  gi.category,
  gi.item_name,
  sp.price
from public.service_prices sp
join public.branches b on b.id = sp.branch_id
join public.services s on s.id = sp.service_id
join public.garment_items gi on gi.id = sp.garment_item_id
where b.branch_name ilike '%T-Nagar%'
  and sp.is_active = true
  and (
    (regexp_replace(lower(btrim(coalesce(s.service_name, ''))), '[^a-z0-9]+', '', 'g') = 'laundryironing'
      and gi.category = 'men'
      and regexp_replace(lower(btrim(coalesce(gi.item_name, ''))), '[^a-z0-9]+', '', 'g') in ('shirt','pant','jeans'))
    or (regexp_replace(lower(btrim(coalesce(s.service_name, ''))), '[^a-z0-9]+', '', 'g') = 'ironing'
      and gi.category = 'men'
      and regexp_replace(lower(btrim(coalesce(gi.item_name, ''))), '[^a-z0-9]+', '', 'g') in ('shirt','pant'))
    or (regexp_replace(lower(btrim(coalesce(s.service_name, ''))), '[^a-z0-9]+', '', 'g') = 'sareeprepleating'
      and gi.category = 'women'
      and regexp_replace(lower(btrim(coalesce(gi.item_name, ''))), '[^a-z0-9]+', '', 'g') = 'saree')
  )
order by s.service_name, gi.item_name;

commit;

-- Rollback instructions:
-- This migration performs an idempotent upsert and can update existing prices.
-- If rollback is required, restore service_prices from a database backup or
-- run a reviewed corrective price upsert with the previous approved values.
