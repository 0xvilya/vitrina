create table if not exists profiles (
  user_id text primary key,
  display_name text not null default '',
  locale text not null default 'ru',
  theme text not null default 'system',
  ton_address text,
  telegram_id text,
  bio text not null default '',
  referral_code text unique,
  referred_by text,
  bonus_nano text not null default '0',
  banned boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists roles (
  user_id text primary key,
  role text not null,
  created_at timestamptz not null default now()
);

create table if not exists shops (
  id text primary key,
  owner_id text not null,
  slug text not null unique,
  name text not null,
  description text not null default '',
  rules text not null default '',
  contact text not null default '',
  logo_url text not null default '',
  cover_url text not null default '',
  verified boolean not null default false,
  is_sample boolean not null default false,
  status text not null default 'active',
  created_at timestamptz not null default now()
);
create index if not exists shops_owner_idx on shops (owner_id);

create table if not exists categories (
  id text primary key,
  parent_id text,
  slug text not null unique,
  name_ru text not null,
  name_en text not null,
  name_pl text not null,
  sort int not null default 0
);

create table if not exists products (
  id text primary key,
  shop_id text not null,
  seller_id text not null,
  category_id text not null,
  subcategory_id text not null default '',
  title_ru text not null,
  title_en text not null default '',
  title_pl text not null default '',
  description_ru text not null,
  description_en text not null default '',
  description_pl text not null default '',
  price_nano text not null,
  discount_bps int not null default 0,
  kind text not null,
  days int not null default 0,
  revisions int not null default 0,
  stock int,
  tags text not null default '',
  terms text not null default '',
  stages text not null default '',
  extras text not null default '',
  image_url text not null default '',
  status text not null default 'pending',
  moderation_status text not null default 'quarantined',
  moderation_reason text not null default '',
  rights_confirmed boolean not null default false,
  is_sample boolean not null default false,
  highlighted boolean not null default false,
  views int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists products_shop_idx on products (shop_id);
create index if not exists products_cat_idx on products (category_id);
create index if not exists products_status_idx on products (status, moderation_status);

create table if not exists product_files (
  id text primary key,
  product_id text not null,
  seller_id text not null,
  filename text not null,
  mime text not null,
  size_bytes int not null,
  sha256 text not null,
  magic_ok boolean not null default false,
  status text not null,
  reason text not null default '',
  content_b64 text,
  created_at timestamptz not null default now()
);
create index if not exists product_files_sha_idx on product_files (sha256);
create index if not exists product_files_product_idx on product_files (product_id);

create table if not exists favorites (
  user_id text not null,
  product_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create table if not exists follows (
  user_id text not null,
  shop_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, shop_id)
);

create table if not exists orders (
  id text primary key,
  buyer_id text not null,
  seller_id text not null,
  shop_id text,
  product_id text,
  task_id text,
  title text not null,
  kind text not null,
  price_nano text not null,
  fee_nano text not null,
  seller_nano text not null,
  discount_nano text not null default '0',
  bonus_nano text not null default '0',
  promo_code text,
  status text not null,
  deal_status text not null,
  tx_hash text unique,
  payer_address text,
  pay_note text not null default '',
  delivered_at timestamptz,
  idempotency_key text unique,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_buyer_idx on orders (buyer_id, created_at desc);
create index if not exists orders_seller_idx on orders (seller_id, created_at desc);

create table if not exists order_events (
  id text primary key,
  order_id text not null,
  actor_id text not null,
  type text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists order_events_order_idx on order_events (order_id, created_at);

create table if not exists deliveries (
  id text primary key,
  order_id text not null unique,
  file_id text,
  token text not null unique,
  downloads int not null default 0,
  max_downloads int not null default 5,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists download_log (
  id text primary key,
  delivery_id text not null,
  user_id text not null,
  created_at timestamptz not null default now()
);

create table if not exists messages (
  id text primary key,
  order_id text not null,
  sender_id text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists messages_order_idx on messages (order_id, created_at);

create table if not exists reviews (
  id text primary key,
  order_id text not null unique,
  author_id text not null,
  seller_id text not null,
  shop_id text not null,
  product_id text,
  rating int not null,
  body text not null,
  reply text,
  created_at timestamptz not null default now()
);
create index if not exists reviews_shop_idx on reviews (shop_id);

create table if not exists tasks (
  id text primary key,
  buyer_id text not null,
  title text not null,
  description text not null,
  budget_nano text not null,
  days int not null,
  category_id text not null default '',
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create table if not exists proposals (
  id text primary key,
  task_id text not null,
  seller_id text not null,
  price_nano text not null,
  days int not null,
  pitch text not null,
  created_at timestamptz not null default now(),
  unique (task_id, seller_id)
);

create table if not exists tickets (
  id text primary key,
  user_id text not null,
  kind text not null,
  order_id text,
  body text not null,
  status text not null default 'OPEN',
  assignee_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists ticket_messages (
  id text primary key,
  ticket_id text not null,
  author_id text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists banners (
  id text primary key,
  title_ru text not null,
  title_en text not null,
  title_pl text not null,
  subtitle_ru text not null default '',
  subtitle_en text not null default '',
  subtitle_pl text not null default '',
  href text not null default '/catalog',
  image_url text not null default '',
  active boolean not null default true,
  is_ad boolean not null default true,
  sort int not null default 0
);

create table if not exists notifications (
  id text primary key,
  user_id text not null,
  title text not null,
  body text not null default '',
  href text not null default '',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on notifications (user_id, created_at desc);

create table if not exists search_history (
  id text primary key,
  user_id text not null,
  query text not null,
  created_at timestamptz not null default now()
);

create table if not exists views (
  id text primary key,
  user_id text not null,
  product_id text not null,
  created_at timestamptz not null default now()
);
create index if not exists views_user_idx on views (user_id, created_at desc);

create table if not exists promocodes (
  code text primary key,
  shop_id text,
  discount_bps int not null,
  max_uses int not null,
  uses int not null default 0,
  active boolean not null default true
);

create table if not exists promo_redemptions (
  code text not null,
  user_id text not null,
  order_id text,
  primary key (code, user_id)
);

create table if not exists loyalty_ledger (
  id text primary key,
  user_id text not null,
  delta_nano text not null,
  reason text not null,
  ref text,
  created_at timestamptz not null default now()
);
create index if not exists loyalty_user_idx on loyalty_ledger (user_id, created_at desc);

create table if not exists audit_log (
  id text primary key,
  actor_id text not null,
  action text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists reports (
  id text primary key,
  reporter_id text not null,
  target_type text not null,
  target_id text not null,
  reason text not null,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create table if not exists appeals (
  id text primary key,
  seller_id text not null,
  product_id text not null,
  body text not null,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create table if not exists legal_docs (
  slug text primary key,
  title_ru text not null,
  title_en text not null,
  title_pl text not null,
  body_ru text not null,
  body_en text not null,
  body_pl text not null,
  updated_at timestamptz not null default now()
);

create table if not exists platform_settings (
  key text primary key,
  value text not null
);

create table if not exists shop_promos (
  id text primary key,
  shop_id text not null,
  code text not null,
  discount_bps int not null,
  active boolean not null default true,
  unique (shop_id, code)
);

insert into categories (id, parent_id, slug, name_ru, name_en, name_pl, sort) values
('programming','', 'programming','Программирование','Programming','Programowanie',10),
('sites','', 'sites','Сайты','Websites','Strony',20),
('bots','', 'bots','Telegram-боты','Telegram bots','Boty Telegram',30),
('design','', 'design','Дизайн','Design','Projektowanie',40),
('graphics','', 'graphics','Графика','Graphics','Grafika',50),
('video','', 'video','Монтаж видео','Video editing','Montaż wideo',60),
('photo','', 'photo','Фото','Photo','Zdjęcia',70),
('software','', 'software','Лицензионный софт','Licensed software','Legalne oprogramowanie',80),
('templates','', 'templates','Шаблоны','Templates','Szablony',90),
('education','', 'education','Обучение','Education','Edukacja',100),
('translation','', 'translation','Переводы','Translation','Tłumaczenia',110),
('marketing','', 'marketing','Маркетинг','Marketing','Marketing',120),
('smm','', 'smm','SMM','SMM','SMM',130),
('music','', 'music','Музыка и аудио','Music and audio','Muzyka i audio',140),
('threed','', 'threed','3D','3D','3D',150),
('slides','', 'slides','Презентации','Presentations','Prezentacje',160),
('consult','', 'consult','Консультации','Consulting','Konsultacje',170),
('custom','', 'custom','Индивидуальные услуги','Custom digital services','Usługi indywidualne',180),
('other','', 'other','Другое легальное','Other legal goods','Inne legalne',190),
('sites-landing','sites','sites-landing','Лендинг','Landing','Landing',21),
('bots-shop','bots','bots-shop','Бот-магазин','Shop bot','Bot sklepu',31),
('design-ui','design','design-ui','Интерфейс','Interface','Interfejs',41),
('graphics-illustration','graphics','graphics-illustration','Иллюстрация','Illustration','Ilustracja',51),
('video-grade','video','video-grade','Цвет и монтаж','Grade and cut','Kolor i montaż',61),
('music-track','music','music-track','Трек','Track','Utwór',141),
('threed-model','threed','threed-model','Модель','Model','Model',151),
('translation-text','translation','translation-text','Текст','Text','Tekst',111)
on conflict (id) do nothing;

insert into shops (id, owner_id, slug, name, description, rules, contact, cover_url, logo_url, verified, is_sample, status) values
('shop-severnaya','seed-studio','severnaya','Северная студия',
 'Образец витрины платформы: легальные цифровые услуги. Это не магазин живого продавца и не оферта на нелегальные товары.',
 'Оплата только через эскроу testnet после развёртывания контракта. Образец нельзя считать подтверждённой сделкой.',
 '','/catalog/banner.jpg','', true, true, 'active'),
('shop-lumen','seed-studio','lumen','Ателье Люмен',
 'Второй образец витрины: графика, 3D и тексты. Рейтинг появится только после реальных завершённых заказов.',
 'Файлы образцов не выдаются как чужой коммерческий контент.','',
 '/catalog/art.jpg','', false, true, 'active')
on conflict (id) do nothing;

insert into products (
  id, shop_id, seller_id, category_id, subcategory_id,
  title_ru, title_en, title_pl, description_ru, description_en, description_pl,
  price_nano, discount_bps, kind, days, revisions, stock, tags, terms, stages, extras,
  image_url, status, moderation_status, moderation_reason, rights_confirmed, is_sample, highlighted, views
) values
('p-web','shop-severnaya','seed-studio','sites','sites-landing',
 'Лендинг для цифрового продукта','Landing page for a digital product','Landing produktu cyfrowego',
 'Одностраничный сайт: структура, адаптив, передача макета. Образец каталога, не краденый шаблон.','A one-page site: structure, responsive layout, source handoff. Catalog sample.','Jednostronicowa witryna. Próbka katalogu.',
 '180000000000',0,'service',10,2,null,'сайт,лендинг','Правки в рамках брифа. Исходники после подтверждения получения.','Бриф, макет, сборка','Доп. язык интерфейса',
 '/catalog/web.jpg','approved','approved','',true,true,true,128),
('p-bot','shop-severnaya','seed-studio','bots','bots-shop',
 'Telegram-бот витрины','Telegram storefront bot','Bot witryny Telegram',
 'Бот с каталогом, заказом и уведомлениями. Без накрутки и без торговли аккаунтами.','A catalog and order bot. No account trading.','Bot katalogu i zamówień.',
 '240000000000',0,'service',14,2,null,'бот,telegram','Техническое задание до старта.','Сценарий, сборка, сдача','Оплата внутри бота не входит',
 '/catalog/bot.jpg','approved','approved','',true,true,false,96),
('p-video','shop-severnaya','seed-studio','video','video-grade',
 'Монтаж ролика до 60 секунд','Edit up to 60 seconds','Montaż do 60 sekund',
 'Сборка ролика из ваших материалов, цвет и титры, которые вы имеете право использовать.','Cut, grade, titles you have rights to.','Montaż z materiałów, do których masz prawa.',
 '90000000000',1500,'service',5,2,null,'видео,монтаж','Исходники остаются у заказчика.','Черновик, правка, финал','',
 '/catalog/video.jpg','approved','approved','',true,true,false,74),
('p-music','shop-severnaya','seed-studio','music','music-track',
 'Короткий аудиопакет','Short audio pack','Krótki pakiet audio',
 'Оригинальный джингл или подложка, написанная для заказа. Это не перепродажа чужого трека.','Original jingle. Not a resale of someone else''s track.','Oryginalny dżingiel, nie odsprzedaż cudzego utworu.',
 '45000000000',0,'digital',3,1,20,'аудио,джингл','Лицензия на использование в вашем проекте.','', '',
 '/catalog/music.jpg','approved','approved','',true,true,false,51),
('p-art','shop-lumen','seed-studio','graphics','graphics-illustration',
 'Серия иллюстраций','Illustration series','Seria ilustracji',
 'Три иллюстрации в согласованной палитре. Автор подтверждает право передачи файлов заказчику.','Three illustrations. Rights are confirmed before delivery.','Trzy ilustracje.',
 '60000000000',2000,'digital',7,2,15,'иллюстрация','Файлы PNG. Без передачи чужих персонажей.','', '',
 '/catalog/art.jpg','approved','approved','',true,true,true,88),
('p-3d','shop-lumen','seed-studio','threed','threed-model',
 'Предметная 3D-модель','Product 3D model','Model 3D produktu',
 'Модель предмета по референсу, который вам принадлежит. Не сканы чужой коммерческой скульптуры.','A model from a reference you own.','Model z referencji, do której masz prawa.',
 '150000000000',0,'service',12,2,null,'3d,модель','Формат OBJ или согласованный.','Блок-аут, детализация, сдача','',
 '/catalog/model.jpg','approved','approved','',true,true,false,40),
('p-translate','shop-lumen','seed-studio','translation','translation-text',
 'Перевод текста до 5 страниц','Translation up to 5 pages','Tłumaczenie do 5 stron',
 'Перевод RU–EN–PL делового текста. Не документы, удостоверяющие личность, и не подделки.','Business text translation. Not identity documents.','Tłumaczenie tekstu biznesowego.',
 '35000000000',0,'service',3,1,null,'перевод','Глоссарий по запросу.','', '',
 '/catalog/translate.jpg','approved','approved','',true,true,false,33),
('p-consult','shop-lumen','seed-studio','consult','',
 'Консультация по запуску витрины','Launch consult','Konsultacja uruchomienia',
 'Часовая консультация: ассортимент, комиссия 3%, споры и что нельзя продавать.','One hour on assortment, the 3% fee, disputes, and prohibited goods.','Godzina o asortymencie, prowizji 3% i sporach.',
 '80000000000',0,'service',2,0,null,'консультация','Без гарантии дохода.','', '',
 '/catalog/banner.jpg','approved','approved','',true,true,false,22)
on conflict (id) do nothing;

insert into banners (id, title_ru, title_en, title_pl, subtitle_ru, subtitle_en, subtitle_pl, href, image_url, active, is_ad, sort) values
('b-main','Цифровые услуги без серой витрины','Digital work, without a grey market','Usługi cyfrowe bez szarej strefy',
 'Комиссия 3% только после завершённой сделки. Реклама.','The 3% fee applies only after a completed deal. Ad.','Prowizja 3% tylko po zakończonej transakcji. Reklama.',
 '/catalog','/catalog/banner.jpg', true, true, 1)
on conflict (id) do nothing;

insert into promocodes (code, shop_id, discount_bps, max_uses, uses, active) values
('WELCOME10', null, 1000, 100000, 0, true)
on conflict (code) do nothing;

insert into platform_settings (key, value) values
('fee_wallet','UQB_tGYt6IIFHT_XlYwfNTzXsz0B19BAmxWD7r0zwzochNRz'),
('fee_bps','300'),
('network','testnet'),
('storage_channel_invite','https://t.me/+xn7pZEvfd09kYTI6'),
('storage_channel_id',''),
('storage_channel_status','not_connected'),
('promotions_enabled','true'),
('owner_user_id',''),
('dispute_hours','72')
on conflict (key) do nothing;

insert into legal_docs (slug, title_ru, title_en, title_pl, body_ru, body_en, body_pl) values
('terms','Пользовательское соглашение','Terms of use','Regulamin',
 $v$Черновик для оператора, не заключение юриста. Vitrina — площадка заказов цифровых товаров и легальных услуг. Интерфейс показывает GRAM, расчёты задуманы в нативной монете TON. До аудита и отдельного решения владельца сеть — только testnet, реальные переводы не исполняются приложением. Регистрация означает согласие с правилами каталога и запрет на нелегальные предложения.$v$,
 $v$Draft for the operator, not a lawyer's opinion. Vitrina is a marketplace for digital goods and legal services. The interface says GRAM; settlement is native TON. Until an audit and an explicit owner decision, the network is testnet only and the app does not execute mainnet transfers.$v$,
 $v$Szkic dla operatora, nie opinia prawnika. Vitrina to giełda dóbr cyfrowych i legalnych usług. Interfejs pokazuje GRAM, rozliczenie jest w natywnym TON. Do audytu sieć to wyłącznie testnet.$v$),
('privacy','Политика конфиденциальности','Privacy','Prywatność',
 $v$Черновик, не юридическое заключение. Обрабатываются идентификатор аккаунта, имя, язык, адрес кошелька, если вы его сохранили, переписка заказа и файлы, которые вы загрузили. Данные нужны для заказа, спора и поддержки. Не продаются как база. Запрос на удаление — через поддержку; финансовые журналы могут храниться, если этого требует учёт спора. Ориентир — GDPR: минимизация, цель, доступ и удаление.$v$,
 $v$Draft, not legal advice. We process account id, name, language, an optional wallet address, order chat and files you upload, for orders, disputes and support. Not sold as a database. Deletion requests go through support; dispute ledgers may be retained. Aimed at GDPR principles.$v$,
 $v$Szkic. Przetwarzamy identyfikator, imię, język, opcjonalny adres portfela, czat zamówienia i pliki. Nie sprzedajemy ich jako bazy. Usunięcie — przez wsparcie.$v$),
('buyers','Правила покупателей','Buyer rules','Zasady kupujących',
 $v$Оплачивайте только заказ, который видите в приложении. Не переводите монеты «напрямую продавцу в обход эскроу». После выдачи цифрового файла есть ограниченное время на спор. Подтверждение получения фиксирует завершение. Оценка — только по своему завершённому заказу.$v$,
 $v$Pay only the order you see in the app. Do not send coins to a seller outside escrow. A dispute window follows digital delivery. A receipt confirmation completes the deal. Reviews require your own completed order.$v$,
 $v$Płać tylko za zamówienie w aplikacji. Nie wysyłaj monet sprzedawcy z pominięciem escrow. Ocena tylko po własnym zakończonym zamówieniu.$v$),
('sellers','Правила продавцов','Seller rules','Zasady sprzedawców',
 $v$Публикуйте только то, что имеете право распространять. Подтверждение прав обязательно и не заменяется проверкой файла. Запрещены краденые аккаунты, вредоносный код, поддельные документы, контрафакт и нелегальные товары. Комиссия 3% удерживается в учёте только после COMPLETED и не начисляется при отмене или возврате.$v$,
 $v$List only what you have the right to distribute. A rights checkbox is not a copyright verdict. Stolen accounts, malware, fake documents, counterfeits and illegal goods are prohibited. The 3% fee is booked only after COMPLETED.$v$,
 $v$Wystawiaj tylko to, do czego masz prawa. Zakazane są kradzione konta, malware, fałszywe dokumenty i towar nielegalny. Prowizja 3% tylko po statusie COMPLETED.$v$),
('refunds','Правила возврата','Refunds','Zwroty',
 $v$До оплаты заказ можно отменить без движения средств. После оплаты возврат делает человек в споре, а не автоматическая выдача файла. Приложение не утверждает, что контракт умеет оценить качество файла. До развёртывания testnet-эскроу деньги не принимаются и не возвращаются приложением.$v$,
 $v$Unpaid orders can be cancelled. After payment a human resolves a refund. The app does not claim a contract can judge file quality. Until testnet escrow is deployed, the app neither takes nor returns funds.$v$,
 $v$Przed płatnością zamówienie można anulować. Po płatności zwrot rozstrzyga człowiek. Do czasu escrow w testnecie aplikacja nie przyjmuje ani nie zwraca środków.$v$),
('disputes','Правила споров','Disputes','Spory',
 $v$Статусы: спор открывается из оплаченного или сданного заказа и не распределяет комиссию, пока нет решения. Решение FINANCE / владельца: возврат или завершение. Бот поддержки не принимает финансовых решений в неоднозначных случаях.$v$,
 $v$A dispute freezes the fee until finance or the owner resolves refund or completion. The support bot does not decide ambiguous money cases.$v$,
 $v$Spór wstrzymuje prowizję do decyzji. Bot nie rozstrzyga niejednoznacznych spraw finansowych.$v$),
('ads','Правила рекламы','Advertising','Reklama',
 $v$Платные места, поднятие и баннеры помечаются как реклама. Инструменты можно выключить в панели владельца. Отдельной подписки Pro нет.$v$,
 $v$Paid placement and banners are labeled as ads. The owner can switch promotion tools off. There is no Pro subscription.$v$,
 $v$Miejsca płatne i banery są oznaczone jako reklama. Nie ma subskrypcji Pro.$v$),
('prohibited','Запрещённые товары','Prohibited goods','Towary zakazane',
 $v$Нельзя: краденые аккаунты и доступы, вредоносное ПО, краденые базы, поддельные документы, контрафакт, краденый контент, оружие, запрещённые вещества и иные нелегальные предложения. Одно неоднозначное слово не блокирует объявление. Явные схемы отклоняются. Проверка не обещает найти всё.$v$,
 $v$No stolen accounts, malware, stolen databases, fake documents, counterfeits, stolen content, weapons, banned substances, or other illegal offers. One ambiguous word does not auto-block. Checks do not promise to find everything.$v$,
 $v$Zakaz: kradzione konta, malware, kradzione bazy, fałszywe dokumenty, podróbki, kradziona treść, broń, substancje zabronione. Jedno niejednoznaczne słowo nie blokuje ogłoszenia.$v$),
('files','Политика файлов','File policy','Polityka plików',
 $v$Файл продавца проверяется по расширению, MIME, сигнатуре и хешу SHA-256. Без ClamAV выдаваемый файл остаётся в карантине. Канал Telegram и S3 подключаются отдельно и не считаются подключёнными, пока сервер это не подтвердил. В канал не пишутся персональные данные покупателя. Повторная выдача — только по записи доставки и лимиту скачиваний.$v$,
 $v$Files are checked for extension, MIME, signature and SHA-256. Without ClamAV, deliverables stay in quarantine. Telegram channel storage and S3 are not treated as connected until the server confirms them. Buyer personal data is not posted to the channel.$v$,
 $v$Pliki są sprawdzane po rozszerzeniu, MIME, sygnaturze i SHA-256. Bez ClamAV plik zostaje w kwarantannie. Kanał Telegram i S3 nie są uznane za podłączone, dopóki serwer tego nie potwierdzi.$v$)
on conflict (slug) do nothing;
