-- Анхны тохиргоо: 1 салбар, 3 чиглэл төлөвүүдтэйгээ. Нэг л удаа ажиллуулна.
-- Үнэ, хаягийг дараа нь админаас засна.

do $$
declare r uuid;
begin
  if exists (select 1 from routes) then
    raise notice 'Чиглэл аль хэдийн бий, seed алгаслаа';
    return;
  end if;

  insert into branches (name, address, phone, hours) values ('Төв салбар', 'Улаанбаатар', '', '10:00–20:00');

  insert into routes (name, country, transport, warehouse_address, price_per_kg, min_fee, volumetric_divisor, eta_days_min, eta_days_max, currency, sort)
  values ('Эрээн авто', 'Хятад', 'auto', 'Эрээний агуулахын хаягаа энд бичнэ. Хүлээн авагч: {code}', 2500, 3000, 6000, 5, 10, 'CNY', 1)
  returning id into r;
  insert into route_statuses (route_id, name, description, sort, is_arrived, is_final, notify) values
    (r, 'Бүртгэгдсэн', 'Трак код бүртгэгдсэн', 1, false, false, false),
    (r, 'Эрээн агуулахад ирсэн', 'Агуулах хүлээн авч жинлэсэн', 2, false, false, true),
    (r, 'Замд гарсан', 'Хилээр гарч УБ руу явж байна', 3, false, false, true),
    (r, 'УБ-д ирсэн', 'Салбарт ирсэн, авахад бэлэн', 4, true, false, true),
    (r, 'Олгосон', 'Хүлээлгэн өгсөн', 5, false, true, false);

  insert into routes (name, country, transport, warehouse_address, price_per_kg, min_fee, volumetric_divisor, eta_days_min, eta_days_max, currency, sort)
  values ('Япон агаар', 'Япон', 'air', 'Японы агуулахын хаяг. Name: Naizuud {code}', 28000, 28000, 5000, 7, 14, 'JPY', 2)
  returning id into r;
  insert into route_statuses (route_id, name, description, sort, is_arrived, is_final, notify) values
    (r, 'Бүртгэгдсэн', 'Трак код бүртгэгдсэн', 1, false, false, false),
    (r, 'Японы агуулахад ирсэн', 'Агуулах хүлээн авсан', 2, false, false, true),
    (r, 'Нислэгт гарсан', 'УБ руу нисэж байна', 3, false, false, true),
    (r, 'Гаальд', 'Гаалийн бүрдүүлэлт', 4, false, false, true),
    (r, 'УБ-д ирсэн', 'Салбарт ирсэн, авахад бэлэн', 5, true, false, true),
    (r, 'Олгосон', 'Хүлээлгэн өгсөн', 6, false, true, false);

  insert into routes (name, country, transport, warehouse_address, price_per_kg, min_fee, volumetric_divisor, eta_days_min, eta_days_max, currency, sort)
  values ('АНУ агаар', 'АНУ', 'air', 'АНУ-ын агуулахын хаяг. Name: Naizuud {code}', 42000, 42000, 5000, 10, 20, 'USD', 3)
  returning id into r;
  insert into route_statuses (route_id, name, description, sort, is_arrived, is_final, notify) values
    (r, 'Бүртгэгдсэн', 'Трак код бүртгэгдсэн', 1, false, false, false),
    (r, 'АНУ агуулахад ирсэн', 'Агуулах хүлээн авсан', 2, false, false, true),
    (r, 'Нислэгт гарсан', 'УБ руу нисэж байна', 3, false, false, true),
    (r, 'Гаальд', 'Гаалийн бүрдүүлэлт', 4, false, false, true),
    (r, 'УБ-д ирсэн', 'Салбарт ирсэн, авахад бэлэн', 5, true, false, true),
    (r, 'Олгосон', 'Хүлээлгэн өгсөн', 6, false, true, false);
end $$;
