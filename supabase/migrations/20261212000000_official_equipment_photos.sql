-- Official product photos from each manufacturer's own product page (og:image), for models with no photo yet.
-- Site-wide share images (logos, generic banners) and photos of a different model are left out.
update public.equipment_models m
set image_url = v.image, image_source_url = v.page, image_usage_status = 'rights_confirmed'
from (values
('5f5347b3','https://www.bezzera.it/uploads/prod_images/Duo/DUO_Featured.jpg','https://www.bezzera.it/it/machines/duo'),
('dcb2de90','https://www.bezzera.it/uploads/prod_images/Unica/UNICA_Featured.jpg','https://www.bezzera.it/en/machines/unica'),
('bf2a57b5','https://commercial.bunn.com/cmsstatic/JPG/35600.0020_MHG_SS_1.jpg','https://commercial.bunn.com/35600.0020'),
('af7493ee','https://beanscorp.cafe24.com/shop2/skin-skin7/v50asset__klassic-red.png','https://www.cafflano.com/klassic.html'),
('41a40724','https://beanscorp.cafe24.com/shop2/skin-skin7/v50asset__kompresso-aplus__product-render.webp','https://www.cafflano.com/kompresso.html'),
('cdb971db','https://www.ceado.com/wp-content/uploads/2025/09/macinacaffe-monodose-professionale-e37z-hero-ceado-grinder.jpg','https://www.ceado.com/en/products/professional-single-dose-coffee-grinder-e37z-hero/'),
('b65994e4','https://www.ceado.com/wp-content/uploads/2025/09/macinacaffe-single-dose-e37z-naked-ceado.jpg','https://www.ceado.com/en/products/single-serve-coffee-grinder-e37z-naked/'),
('89655240','https://fellowproducts.com/cdn/shop/products/Stagg-XF-Pour-Over-Set-01.png?v=1757441497','https://fellowproducts.com/products/stagg-xf-pour-over-set'),
('17cdc83c','https://www.fiorenzatohome.com/ogimagefiorenzatoallground.jpg','https://www.fiorenzatohome.com/allground-classic.php?language=ita'),
('ddb0ce46','https://www.graef.de/media/thumbs/73/f6/25efaf49105e413f8d36cc70c08eb597e66d/1200x628_crop=center/managed/42/dd/42dd4380683cd2060271ab70d5ab19cd/ESTESS4.JPG.thumb.JPG','https://www.graef.de/de/p/siebtraeger-espressomaschine-estessa/'),
('82bf65bf','https://www.kalita.co.jp/upload/201411051510412268315004.png','https://www.kalita.co.jp/products/waveseries/3133'),
('9aed6c6a','https://www.kalita.co.jp/upload/201411051510412268315004.png','https://www.kalita.co.jp/products/waveseries/3135'),
('380f88b5','https://www.kitchenaid.com/is/image/content/dam/global/kitchenaid/countertop-appliance/portable/images/hero-KCG8433DG.tif?wid=1200&hei=630&fit=crop&fmt=jpg&color=ffffff','https://www.kitchenaid.com/countertop-appliances/coffee-products/coffee-grinders/p.burr-coffee-grinder.kcg8433dg.html'),
('66d5ed16','https://cdn.sanity.io/images/xb4mqxnu/production/e7f34254fc6bf875ea29986e80e6e419057dbf69-800x984.webp','https://macap.it/en/products/leo-line/leo-55/leo-55-essential'),
('33ac8dea','https://cdn.sanity.io/images/xb4mqxnu/production/0393ff49d12dac2fa6ee62cac9ec810d2db81c64-800x984.webp','https://macap.it/en/products/pro-line/pro-instant/m42m'),
('974e4ac0','https://cdn.sanity.io/images/xb4mqxnu/production/e38eb6525025e09549c9322d76195368690d02ee-800x1000.png','https://macap.it/en/products/supra-g-series/supra-68-g-series/supra-68-g-series'),
('57ca1ceb','https://cdn.sanity.io/images/i31yzldb/production/5359a615a01a14d6009b74d1a9a9316d1972a12f-1201x1201.webp','https://us.macap.it/products/pro-line/pro-instant/supra-83'),
('07777982','https://assets.breville.com/cdn-cgi/image/width=1300,format=auto/Lelit/PESMX02/PESMX02BSS1BXX1.png?pdp','https://www.lelit.com/en-us/product/marax-pesmx02?sku=PESMX02BLK1BXX1'),
('7491f301','https://mhw3bomber.com/cdn/shop/files/3.0mini-pro-B.jpg?v=1776243912','https://mhw3bomber.com/products/mhw-3bomber-cube-coffee-scale-3-0-mini-pro'),
('e2bc0eb7','https://global-uploads.webflow.com/5f2555e690a4d02c47b71375/620be21e8757cb40f5fff080_DSCF8851-3.jpg','https://www.orea.uk/orea-brewer-v3'),
('fe58b6b3','https://www.quickmill.it/wp-content/uploads/2025/08/9-1.png','https://www.quickmill.it/prodotti/pegaso/'),
('4ad7b38d','https://www.sanremomachines.com/wp-content/uploads/2024/06/D8-PRO_total.jpg','https://www.sanremomachines.com/prodotti-sanremo/d8/'),
('db960295','https://www.sanremomachines.com/wp-content/uploads/2022/09/X-One_Cover-sito.png','https://www.sanremomachines.com/prodotti-sanremo/x-one/'),
('4da8eb5e','https://slayerespresso.com/wp-content/uploads/2024/06/model-feat-stmsng.jpg','https://slayerespresso.com/product/steam-single/'),
('f859a1a7','https://assets.4flow.cloud/THUMB_DCF02SSEU.jpg.jpg?pEFs=cVY2M1MyN1ZOMFFadEQ5ZlVOMzhVN0g4NTMvSVlqcUp0alI0UndGTDZiNUxmSkNNKytLVnQzcm9kc0R4RW93UUJKQnlVZWpOZDJ6UG10RWJSOEhyS1NEeS9vbTh4WExveHVTamp6djFRbjRPeGlwRHVLeU5jckVjOHBaYUd3VWdkSDlLVmhvdDZpbmdVMmdpQmpsUEdienB1QWJxZmlGc3NPeWp6QkNXQ2I4PQ','https://www.smeg.com/products/DCF02SSEU'),
('88279ab1','https://static1.squarespace.com/static/60d0e3f1becdc5075d5d6b83/t/67e16a3b1b6b5f75006fa618/1742826043408/231124_Strietman1938_HIRES.jpg?format=1500w','https://strietman.squarespace.com/ct2'),
('be8494f4','https://synesso.com/wp-content/uploads/2021/05/Website_Hydra_HandsOn-1024x661.png','https://synesso.com/products/mvp-hydra/'),
('fc0deb63','https://cdn.shopify.com/s/files/1/0732/0067/files/Wacaco_Exagrind_101_PNG_LD.png?v=1706258778','https://www.wacaco.com/products/exagrind')
) as v(prefix, image, page)
where m.id::text like v.prefix || '%' and m.image_url is null
  and (select count(*) from public.equipment_models x where x.id::text like v.prefix || '%') = 1;