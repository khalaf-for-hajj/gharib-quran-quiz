-- =====================================================================
-- مسابقة غريب القرآن — التحديث الثاني: لوحة الإدارة ومجموعات الأسئلة
-- الصقه في SQL Editor ← New query ← Run  (مرة واحدة، بعد ملف supabase.sql الأول)
-- آمن إذا شُغّل أكثر من مرة، ولا يحذف أي غرفة أو نتيجة سابقة.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- جداول جديدة ----------
create table if not exists public.quiz_settings (       -- حالة المسابقة وكلمة مرور المشرف العام
  id         int primary key default 1 check (id = 1),
  open       boolean not null default true,
  admin_hash text
);
insert into public.quiz_settings(id) values (1) on conflict do nothing;

create table if not exists public.quiz_sets (            -- مجموعات الأسئلة
  id         serial primary key,
  name       text not null,
  questions  jsonb not null default '[]',
  active     boolean not null default true,
  sort       int not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.quiz_room_q (          -- أسئلة كل غرفة (تُقرأ مرة واحدة)
  code text primary key references public.quiz_rooms(code) on delete cascade,
  qs   jsonb not null
);

alter table public.quiz_players add column if not exists left_at timestamptz;

alter table public.quiz_settings enable row level security;
alter table public.quiz_sets     enable row level security;
alter table public.quiz_room_q   enable row level security;
drop policy if exists "quiz read room q" on public.quiz_room_q;
create policy "quiz read room q" on public.quiz_room_q for select to anon, authenticated using (true);
revoke all on public.quiz_settings, public.quiz_sets, public.quiz_room_q from anon, authenticated;
grant select on public.quiz_room_q to anon, authenticated;

-- ---------- الأسئلة الحالية (تُضاف مرة واحدة فقط إذا كان الجدول فارغاً) ----------
insert into public.quiz_sets(name, questions, sort)
select s.name, s.questions, s.sort
from jsonb_to_recordset($seed$[{"name":"المجموعة الأولى","sort":1,"questions":[{"w":"فَارِهِينَ","v":"وَتَنْحِتُونَ مِنَ الْجِبَالِ بُيُوتًا [[فَارِهِينَ]]","s":"الشعراء","a":149,"c":"ماهرين بنحتها، أَشِرين بَطِرين","d":["خائفين من العذاب","فقراء محتاجين","مسرعين في البناء"],"n":"قالها صالح (ع) لقومه ثمود الذين نحتوا بيوتهم في الجبال."},{"w":"فُطُورٍ","v":"مَا تَرَى فِي خَلْقِ الرَّحْمَنِ مِنْ تَفَاوُتٍ فَارْجِعِ الْبَصَرَ هَلْ تَرَى مِنْ [[فُطُورٍ]]","s":"الملك","a":3,"c":"شقوق وصدوع","d":["أعمدة ترفعها","نجوم متناثرة","ظلمات متراكمة"]},{"w":"قَائِلُونَ","v":"وَكَمْ مِنْ قَرْيَةٍ أَهْلَكْنَاهَا فَجَاءَهَا بَأْسُنَا بَيَاتًا أَوْ هُمْ [[قَائِلُونَ]]","s":"الأعراف","a":4,"c":"نائمون في نصف النهار","d":["متكلّمون في مجالسهم","قائمون للصلاة","مسافرون في الطريق"],"n":"من القيلولة، وهي نومة منتصف النهار. و«بَيَاتًا»: ليلاً."},{"w":"فَكُبْكِبُوا","v":"[[فَكُبْكِبُوا]] فِيهَا هُمْ وَالْغَاوُونَ","s":"الشعراء","a":94,"c":"فجُمِعوا وأُلقوا على وجوههم","d":["فهربوا منها","فبكوا وندموا","فتفرّقوا عنها"],"n":"أي في الجحيم."},{"w":"وِفَاقًا","v":"جَزَاءً [[وِفَاقًا]]","s":"النبأ","a":26,"c":"عادلاً موافقًا لأعمالهم","d":["عظيمًا لا يوصف","مؤجّلًا إلى حين","متفرّقًا على مراحل"]},{"w":"لُدًّا","v":"فَإِنَّمَا يَسَّرْنَاهُ بِلِسَانِكَ لِتُبَشِّرَ بِهِ الْمُتَّقِينَ وَتُنْذِرَ بِهِ قَوْمًا [[لُدًّا]]","s":"مريم","a":97,"c":"شديدي الخصومة بالباطل","d":["ضعفاء مساكين","غافلين لاهين","بعيدين عن الديار"]},{"w":"أَحْوَى","v":"فَجَعَلَهُ غُثَاءً [[أَحْوَى]]","s":"الأعلى","a":5,"c":"متغيّرًا مائلًا إلى السواد","d":["أخضر نضرًا","كثيرًا متراكمًا","طويلًا مرتفعًا"],"n":"الغُثاء: ما يحمله السيل من يابس النبات، فالمرعى الأخضر يصير يابسًا داكنًا."},{"w":"نَبْرَأَهَا","v":"مَا أَصَابَ مِنْ مُصِيبَةٍ فِي الْأَرْضِ وَلَا فِي أَنْفُسِكُمْ إِلَّا فِي كِتَابٍ مِنْ قَبْلِ أَنْ [[نَبْرَأَهَا]]","s":"الحديد","a":22,"c":"نخلقها ونوجدها","d":["نُبعدها عنكم","نكشفها لكم","نُعلنها للناس"],"n":"ومنه اسمه تعالى «البارئ» أي الخالق."},{"w":"ذِي الْأَوْتَادِ","v":"وَفِرْعَوْنَ [[ذِي الْأَوْتَادِ]]","s":"الفجر","a":10,"c":"صاحب الجنود الذين ثبّتوا مُلكه","d":["صاحب الجبال العالية","صاحب الخيام الكثيرة","صاحب الكنوز المدفونة"]},{"w":"أَلْفَوْا","v":"إِنَّهُمْ [[أَلْفَوْا]] آبَاءَهُمْ ضَالِّينَ","s":"الصافات","a":69,"c":"وجدوا","d":["أحبّوا","خالفوا","تركوا"]},{"w":"وَتَبَتَّلْ","v":"وَاذْكُرِ اسْمَ رَبِّكَ [[وَتَبَتَّلْ]] إِلَيْهِ تَبْتِيلًا","s":"المزمل","a":8,"c":"انقطِعْ إليه بالعبادة وأخلِص","d":["تمهّلْ في القراءة","اسأله المغفرة","تواضعْ للناس"],"ab":"رُوي عن أهل البيت (ع) أن التبتّل من هيئات الدعاء، وهو رفع اليدين إلى الله تضرّعًا."},{"w":"رِكْزًا","v":"وَكَمْ أَهْلَكْنَا قَبْلَهُمْ مِنْ قَرْنٍ هَلْ تُحِسُّ مِنْهُمْ مِنْ أَحَدٍ أَوْ تَسْمَعُ لَهُمْ [[رِكْزًا]]","s":"مريم","a":98,"c":"صوتًا خفيًّا","d":["أثرًا باقيًا","خبرًا متناقلًا","ذِكرًا حسنًا"]},{"w":"وَضِعْفَ الْمَمَاتِ","v":"إِذًا لَأَذَقْنَاكَ ضِعْفَ الْحَيَاةِ [[وَضِعْفَ الْمَمَاتِ]] ثُمَّ لَا تَجِدُ لَكَ عَلَيْنَا نَصِيرًا","s":"الإسراء","a":75,"c":"عذابًا مضاعفًا في الآخرة","d":["ضعف الجسد عند الموت","الموت مرّتين","قِصَر العمر"]},{"w":"فُرُطًا","v":"وَلَا تُطِعْ مَنْ أَغْفَلْنَا قَلْبَهُ عَنْ ذِكْرِنَا وَاتَّبَعَ هَوَاهُ وَكَانَ أَمْرُهُ [[فُرُطًا]]","s":"الكهف","a":28,"c":"هلاكًا وضياعًا","d":["مستقيمًا معتدلًا","سريعًا عاجلًا","مستورًا خفيًّا"]},{"w":"الْمَرْفُودُ","v":"وَأُتْبِعُوا فِي هَذِهِ لَعْنَةً وَيَوْمَ الْقِيَامَةِ بِئْسَ الرِّفْدُ [[الْمَرْفُودُ]]","s":"هود","a":99,"c":"المُعطى لهم","d":["المرفوع عنهم","المحفوظ لهم","الموعود به"],"n":"الرِّفد: العطاء. فاللعنة التي أُتبعوها بئس العطاء الذي أُعطوه."},{"w":"حَاضِرَةَ الْبَحْرِ","v":"وَاسْأَلْهُمْ عَنِ الْقَرْيَةِ الَّتِي كَانَتْ [[حَاضِرَةَ الْبَحْرِ]] إِذْ يَعْدُونَ فِي السَّبْتِ","s":"الأعراف","a":163,"c":"قريبة منه، على ساحل البحر الأحمر","d":["في وسط البحر","غارقة تحت البحر","ميناء للسفن الكبيرة"],"n":"وهي قرية أيلة في أكثر التفاسير، وأهلها أصحاب السبت."},{"w":"إِصْرِي","v":"قَالَ أَأَقْرَرْتُمْ وَأَخَذْتُمْ عَلَى ذَلِكُمْ [[إِصْرِي]] قَالُوا أَقْرَرْنَا","s":"آل عمران","a":81,"c":"عهدي","d":["ذنبي","كتابي","سرّي"],"n":"في ميثاق النبيين: أن يؤمنوا بالرسول المصدِّق لما معهم وينصروه.","ab":"في تفسير القمّي عن الإمام الصادق (ع): «لتؤمننّ به» يعني رسول الله (ص)، «ولتنصرنّه» يعني أمير المؤمنين (ع)."},{"w":"مُفْرَطُونَ","v":"لَا جَرَمَ أَنَّ لَهُمُ النَّارَ وَأَنَّهُمْ [[مُفْرَطُونَ]]","s":"النحل","a":62,"c":"متروكون في النار منسيّون","d":["مسرفون في المعاصي","معذَّبون قليلًا ثم يخرجون","مستعجلون للعذاب"]},{"w":"عَتِيدٌ","v":"وَقَالَ قَرِينُهُ هَذَا مَا لَدَيَّ [[عَتِيدٌ]]","s":"ق","a":23,"c":"ما عندي من ديوان عمله مُعَدٌّ محفوظ حاضر","d":["عنيدٌ متكبّر","قديمٌ بالٍ","ثقيلٌ لا يُحمل"],"n":"القرين: الملَك الموكّل بكتابة عمله."},{"w":"وَسُعُرٍ","v":"فَقَالُوا أَبَشَرًا مِنَّا وَاحِدًا نَتَّبِعُهُ إِنَّا إِذًا لَفِي ضَلَالٍ [[وَسُعُرٍ]]","s":"القمر","a":24,"c":"جنون","d":["نار مشتعلة","عُزلة","فقر"],"n":"قالها قوم ثمود عن نبيّهم صالح (ع)."}]},{"name":"المجموعة الثانية","sort":2,"questions":[{"w":"لِأُولِي النُّهَى","v":"كُلُوا وَارْعَوْا أَنْعَامَكُمْ إِنَّ فِي ذَلِكَ لَآيَاتٍ [[لِأُولِي النُّهَى]]","s":"طه","a":54,"c":"لذوي العقول السليمة","d":["لأهل القرى","للعلماء بالنجوم","للرعاة"],"ab":"رُوي في الكافي عن رسول الله (ص): «إنّ خياركم أولو النُّهى»، ووصفهم بحُسن الخُلق ورزانة الحِلم وصلة الرحم وبرّ الوالدين."},{"w":"حَدَبٍ","v":"حَتَّى إِذَا فُتِحَتْ يَأْجُوجُ وَمَأْجُوجُ وَهُمْ مِنْ كُلِّ [[حَدَبٍ]] يَنْسِلُونَ","s":"الأنبياء","a":96,"c":"مرتفع من الأرض","d":["باب مغلق","نفق تحت الأرض","بحر واسع"],"n":"و«يَنْسِلُون»: يُسرعون."},{"w":"سَنَا","v":"يَكَادُ [[سَنَا]] بَرْقِهِ يَذْهَبُ بِالْأَبْصَارِ","s":"النور","a":43,"c":"ضوء ولمعان","d":["صوت ورعد","سرعة","شدّة الحرارة"]},{"w":"غَمْرَةٍ","v":"بَلْ قُلُوبُهُمْ فِي [[غَمْرَةٍ]] مِنْ هَذَا وَلَهُمْ أَعْمَالٌ مِنْ دُونِ ذَلِكَ هُمْ لَهَا عَامِلُونَ","s":"المؤمنون","a":63,"c":"ضلال وغفلة عن هذا القرآن","d":["يقين وطمأنينة","شوق ومحبّة","خوف ورهبة"]},{"w":"هَوْنًا","v":"وَعِبَادُ الرَّحْمَنِ الَّذِينَ يَمْشُونَ عَلَى الْأَرْضِ [[هَوْنًا]]","s":"الفرقان","a":63,"c":"بسكينة ووقار وتواضع","d":["بسرعة وعجلة","حفاةً","في الليل"],"ab":"رُوي عن أهل البيت (ع): هو الرجل يمشي على طبيعته التي خُلق عليها، لا يتكلّف ولا يتبختر."},{"w":"لَأَوَّاهٌ","v":"إِنَّ إِبْرَاهِيمَ [[لَأَوَّاهٌ]] حَلِيمٌ","s":"التوبة","a":114,"c":"كثير الدعاء والتضرّع","d":["كثير الأسفار","كثير المال","شديد الغضب"],"ab":"في الكافي عن أهل البيت (ع): «الأوّاه: الدَّعّاء»، أي كثير الدعاء."},{"w":"تَأَذَّنَ","v":"وَإِذْ [[تَأَذَّنَ]] رَبُّكُمْ لَئِنْ شَكَرْتُمْ لَأَزِيدَنَّكُمْ وَلَئِنْ كَفَرْتُمْ إِنَّ عَذَابِي لَشَدِيدٌ","s":"إبراهيم","a":7,"c":"أعلَمَ إعلامًا مؤكّدًا","d":["أذِن وسمح","استمع وأنصت","أمر بالأذان"]},{"w":"أَكِنَّةً","v":"وَجَعَلْنَا عَلَى قُلُوبِهِمْ [[أَكِنَّةً]] أَنْ يَفْقَهُوهُ","s":"الإسراء","a":46,"c":"أغطية، ومفردها: كِنان","d":["أقفال، ومفردها: قُفل","أختام، ومفردها: خَتْم","حواجز، ومفردها: حاجز"]},{"w":"مَقِيلًا","v":"أَصْحَابُ الْجَنَّةِ يَوْمَئِذٍ خَيْرٌ مُسْتَقَرًّا وَأَحْسَنُ [[مَقِيلًا]]","s":"الفرقان","a":24,"c":"منزلًا مريحًا","d":["كلامًا طيّبًا","طعامًا شهيًّا","رُفقة صالحة"]},{"w":"مَثْبُورًا","v":"وَإِنِّي لَأَظُنُّكَ يَا فِرْعَوْنُ [[مَثْبُورًا]]","s":"الإسراء","a":102,"c":"هالكًا ملعونًا","d":["مسحورًا","مغرورًا","مكسورًا مهزومًا"],"n":"قالها موسى (ع) لفرعون، ردًّا على قوله: «إني لأظنك يا موسى مسحورًا»."},{"w":"لِلْمُتَوَسِّمِينَ","v":"إِنَّ فِي ذَلِكَ لَآيَاتٍ [[لِلْمُتَوَسِّمِينَ]]","s":"الحجر","a":75,"c":"المتفرّسين الذين يعرفون الحقائق بالعلامات","d":["المسافرين في الأرض","أصحاب الوشوم","المتصدّقين"],"ab":"في الكافي عن أمير المؤمنين (ع): «كان رسول الله (ص) المتوسِّم، وأنا من بعده، والأئمة من ذريتي المتوسِّمون»."},{"w":"رِيعٍ","v":"أَتَبْنُونَ بِكُلِّ [[رِيعٍ]] آيَةً تَعْبَثُونَ","s":"الشعراء","a":128,"c":"مكان مرتفع","d":["بستان","سوق","بئر"],"n":"قالها هود (ع) لقومه عاد."},{"w":"هَامِدَةً","v":"وَتَرَى الْأَرْضَ [[هَامِدَةً]] فَإِذَا أَنْزَلْنَا عَلَيْهَا الْمَاءَ اهْتَزَّتْ وَرَبَتْ","s":"الحج","a":5,"c":"يابسة ميتة لا نبات فيها","d":["خضراء مزهرة","مرتفعة","مبتلّة بالمطر"]},{"w":"حَمُولَةً","v":"وَمِنَ الْأَنْعَامِ [[حَمُولَةً]] وَفَرْشًا","s":"الأنعام","a":142,"c":"الكبار من الأنعام التي يُحمل عليها","d":["الأحمال والأثقال","الإناث الحوامل","الصغار التي تُذبح"],"n":"و«فَرْشًا»: صغارها القريبة من الأرض كالغنم."},{"w":"الْمُؤْتَفِكَةَ","v":"[[وَالْمُؤْتَفِكَةَ]] أَهْوَى","s":"النجم","a":53,"c":"مدائن قوم لوط (ع) التي قُلبت على أهلها","d":["مدينة قوم عاد","قرية أصحاب السبت","مدينة فرعون"],"n":"و«أهوى»: أسقطها إلى الأرض بعد رفعها."},{"w":"الرَّقِيمِ","v":"أَمْ حَسِبْتَ أَنَّ أَصْحَابَ الْكَهْفِ [[وَالرَّقِيمِ]] كَانُوا مِنْ آيَاتِنَا عَجَبًا","s":"الكهف","a":9,"c":"لوح أو حجر رُقمت فيه أسماؤهم","d":["كلبهم الذي رافقهم","الجبل الذي فيه الكهف","الملك الذي فرّوا منه"],"n":"الرَّقْم: الكتابة. وقيل: الرقيم اسم مكان."},{"w":"فَادَّارَأْتُمْ","v":"وَإِذْ قَتَلْتُمْ نَفْسًا [[فَادَّارَأْتُمْ]] فِيهَا وَاللَّهُ مُخْرِجٌ مَا كُنْتُمْ تَكْتُمُونَ","s":"البقرة","a":72,"c":"تنازعتم وتدافعتم تهمة القتل","d":["اختبأتم","ندمتم","تصالحتم"],"n":"من قصة بقرة بني إسرائيل."},{"w":"خَرَقَهَا","v":"فَانْطَلَقَا حَتَّى إِذَا رَكِبَا فِي السَّفِينَةِ [[خَرَقَهَا]]","s":"الكهف","a":71,"c":"قلع لوحًا من ألواحها","d":["أغرقها","أحرقها","باعها"],"n":"من قصة موسى (ع) مع العبد الصالح."},{"w":"حُسُومًا","v":"سَخَّرَهَا عَلَيْهِمْ سَبْعَ لَيَالٍ وَثَمَانِيَةَ أَيَّامٍ [[حُسُومًا]]","s":"الحاقة","a":7,"c":"متتابعة لا تفتُر ولا تنقطع","d":["باردة","قليلة","متفرّقة"],"n":"الريح التي أُرسلت على قوم عاد."},{"w":"سَرِيًّا","v":"فَنَادَاهَا مِنْ تَحْتِهَا أَلَّا تَحْزَنِي قَدْ جَعَلَ رَبُّكِ تَحْتَكِ [[سَرِيًّا]]","s":"مريم","a":24,"c":"جدول ماء","d":["ظلًّا","طعامًا","فراشًا"],"n":"نهر صغير أجراه الله لمريم (ع) عند ولادة عيسى (ع)."}]},{"name":"المجموعة الثالثة","sort":3,"questions":[{"w":"لُجَّةً","v":"فَلَمَّا رَأَتْهُ حَسِبَتْهُ [[لُجَّةً]] وَكَشَفَتْ عَنْ سَاقَيْهَا","s":"النمل","a":44,"c":"ماءً كثيرًا عميقًا","d":["زجاجًا","سرابًا","حديقة"],"n":"هي ملكة سبأ، وكان الصرح من زجاج صافٍ فظنّته ماءً."},{"w":"رَهْوًا","v":"وَاتْرُكِ الْبَحْرَ [[رَهْوًا]] إِنَّهُمْ جُنْدٌ مُغْرَقُونَ","s":"الدخان","a":24,"c":"ساكنًا منفرجًا على حاله","d":["هائجًا","مغلقًا","جافًّا"],"n":"أُمر موسى (ع) أن يترك البحر مفتوحًا بعد عبوره ليدخله فرعون وجنوده."},{"w":"يُضَاهِئُونَ","v":"ذَلِكَ قَوْلُهُمْ بِأَفْوَاهِهِمْ [[يُضَاهِئُونَ]] قَوْلَ الَّذِينَ كَفَرُوا مِنْ قَبْلُ","s":"التوبة","a":30,"c":"يشابهون","d":["يخالفون","يكتمون","يسخرون من"]},{"w":"سِحْرَانِ تَظَاهَرَا","v":"قَالُوا [[سِحْرَانِ تَظَاهَرَا]] وَقَالُوا إِنَّا بِكُلٍّ كَافِرُونَ","s":"القصص","a":48,"c":"تعاونا، يقصدون التوراة والقرآن","d":["تشابها في اللفظ","ظهرا في وقت واحد","تغلّبا على السحرة"]},{"w":"عِضِينَ","v":"الَّذِينَ جَعَلُوا الْقُرْآنَ [[عِضِينَ]]","s":"الحجر","a":91,"c":"أجزاءً متفرّقة، آمنوا ببعضه وكفروا ببعض","d":["متروكًا مهجورًا","محفوظًا في الصدور","مكتوبًا على الجلود"]},{"w":"ثَانِيَ","v":"[[ثَانِيَ]] عِطْفِهِ لِيُضِلَّ عَنْ سَبِيلِ اللَّهِ","s":"الحج","a":9,"c":"لاويًا عنقه تكبّرًا وإعراضًا","d":["مكرّرًا كلامه","مرّةً ثانية","راجعًا تائبًا"],"n":"العِطْف: الجانب."},{"w":"مَحِيصٍ","v":"فَنَقَّبُوا فِي الْبِلَادِ هَلْ مِنْ [[مَحِيصٍ]]","s":"ق","a":36,"c":"مهرب ومفرّ","d":["مكان إقامة","طعام","ناصر"],"n":"و«نَقَّبُوا»: طافوا وفتّشوا."},{"w":"بِقِيعَةٍ","v":"وَالَّذِينَ كَفَرُوا أَعْمَالُهُمْ كَسَرَابٍ [[بِقِيعَةٍ]] يَحْسَبُهُ الظَّمْآنُ مَاءً","s":"النور","a":39,"c":"أرض منبسطة مستوية، جمع قاع","d":["نهر جافّ","وادٍ عميق","جبل مرتفع"]},{"w":"بَاخِعٌ","v":"فَلَعَلَّكَ [[بَاخِعٌ]] نَفْسَكَ عَلَى آثَارِهِمْ إِنْ لَمْ يُؤْمِنُوا بِهَذَا الْحَدِيثِ أَسَفًا","s":"الكهف","a":6,"c":"مُهلكٌ نفسك حزنًا","d":["مُتعبٌ جسدك","ساكتٌ عنهم","غاضبٌ منهم"],"n":"خطاب للنبي (ص) في شدّة حرصه على هداية قومه."},{"w":"صِحَافٍ","v":"يُطَافُ عَلَيْهِمْ [[بِصِحَافٍ]] مِنْ ذَهَبٍ وَأَكْوَابٍ","s":"الزخرف","a":71,"c":"أوانٍ وقِصاع واسعة، مفردها: صَحْفة","d":["صُحُف وكتب مكتوبة","ثياب من حرير","أساور وحُليّ"],"n":"وصف لنعيم أهل الجنة. و«الأكواب»: أقداح لا عُرى لها."}]}]$seed$::jsonb) as s(name text, questions jsonb, sort int)
where not exists (select 1 from public.quiz_sets);

-- ---------- المشرف العام ----------
create or replace function public.quiz_is_admin(p_pass text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from quiz_settings
                  where id = 1 and admin_hash is not null and admin_hash = crypt(coalesce(p_pass, ''), admin_hash))
$$;
revoke execute on function public.quiz_is_admin(text) from public, anon, authenticated;

-- تعيين كلمة المرور: يُشغَّل من SQL Editor فقط، ولا يستطيع الزوار تشغيله
create or replace function public.quiz_set_admin_password(p_new text) returns void
language sql security definer set search_path = public, extensions as $$
  update quiz_settings set admin_hash = crypt(p_new, gen_salt('bf')) where id = 1
$$;
revoke execute on function public.quiz_set_admin_password(text) from public, anon, authenticated;

create or replace function public.quiz_admin_login(p_pass text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not quiz_is_admin(p_pass) then perform pg_sleep(0.6); return null; end if;
  return jsonb_build_object('open', (select open from quiz_settings where id = 1));
end $$;

create or replace function public.quiz_admin_set_open(p_pass text, p_open boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not quiz_is_admin(p_pass) then raise exception 'not admin'; end if;
  update quiz_settings set open = p_open where id = 1;
  return p_open;
end $$;

create or replace function public.quiz_admin_change_password(p_pass text, p_new text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not quiz_is_admin(p_pass) then raise exception 'not admin'; end if;
  if length(coalesce(p_new, '')) < 6 then raise exception 'short'; end if;
  update quiz_settings set admin_hash = crypt(p_new, gen_salt('bf')) where id = 1;
  return true;
end $$;

create or replace function public.quiz_admin_sets(p_pass text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not quiz_is_admin(p_pass) then raise exception 'not admin'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'active', active, 'sort', sort, 'questions', questions)
                                    order by sort, id) from quiz_sets), '[]');
end $$;

create or replace function public.quiz_admin_save_set(p_pass text, p_id int, p_name text, p_questions jsonb, p_active boolean, p_sort int) returns int
language plpgsql security definer set search_path = public as $$
declare nid int;
begin
  if not quiz_is_admin(p_pass) then raise exception 'not admin'; end if;
  if jsonb_typeof(p_questions) <> 'array' then raise exception 'bad questions'; end if;
  if p_id is null then
    insert into quiz_sets(name, questions, active, sort) values (btrim(p_name), p_questions, coalesce(p_active, true), coalesce(p_sort, 0))
    returning id into nid;
  else
    update quiz_sets set name = btrim(p_name), questions = p_questions, active = coalesce(p_active, active),
           sort = coalesce(p_sort, sort), updated_at = now() where id = p_id returning id into nid;
  end if;
  return nid;
end $$;

create or replace function public.quiz_admin_delete_set(p_pass text, p_id int) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not quiz_is_admin(p_pass) then raise exception 'not admin'; end if;
  delete from quiz_sets where id = p_id;
  return found;
end $$;

create or replace function public.quiz_admin_report(p_pass text, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not quiz_is_admin(p_pass) then raise exception 'not admin'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'code', r.code, 'meta', r.meta, 'state', r.state, 'summary', r.summary,
             'created_at', r.created_at, 'updated_at', r.updated_at,
             'players', (select count(*) from quiz_players p where p.code = r.code),
             'left', (select count(*) from quiz_players p where p.code = r.code and p.left_at is not null),
             'answers', (select count(*) from quiz_answers a where a.code = r.code))
           order by r.created_at desc)
      from quiz_rooms r where r.created_at >= p_from and r.created_at < p_to), '[]');
end $$;

create or replace function public.quiz_admin_purge(p_pass text, p_before timestamptz) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not quiz_is_admin(p_pass) then raise exception 'not admin'; end if;
  delete from quiz_rooms where created_at < p_before;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- دوال إداري الباص واللاعبين ----------
-- حالة المسابقة ومجموعات الأسئلة المتاحة
create or replace function public.quiz_info() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'open', (select open from quiz_settings where id = 1),
    'sets', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'count', jsonb_array_length(questions)) order by sort, id)
                        from quiz_sets where active and jsonb_array_length(questions) > 0), '[]'))
$$;

create or replace function public.quiz_set_questions(p_id int) returns jsonb
language sql stable security definer set search_path = public as $$
  select questions from quiz_sets where id = p_id and active
$$;

-- إنشاء غرفة: يُرفض إذا كانت المسابقة مغلقة من الإدارة
drop function if exists public.quiz_create(text, text, jsonb);
create or replace function public.quiz_create(p_code text, p_key text, p_meta jsonb, p_qs jsonb) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce((select open from quiz_settings where id = 1), true) then return 'closed'; end if;
  if p_code !~ '^[0-9]{4}$' or length(p_key) < 16 or jsonb_typeof(p_qs) <> 'array' or jsonb_array_length(p_qs) = 0 then
    return 'bad';
  end if;
  insert into quiz_rooms(code, meta) values (p_code, p_meta) on conflict (code) do nothing;
  if not found then return 'dup'; end if;
  insert into quiz_hosts(code, key) values (p_code, p_key);
  insert into quiz_room_q(code, qs) values (p_code, p_qs);
  return 'ok';
end $$;

-- دخول لاعب (أو رجوعه بعد خروجه) إلى مجموعة لم تمتلئ
create or replace function public.quiz_join(p_code text, p_uid text, p_key text, p_name text, p_g int) returns text
language plpgsql security definer set search_path = public as $$
declare r quiz_rooms; n int; mx int; pl quiz_players;
begin
  select * into r from quiz_rooms where code = p_code;
  if not found then return 'noroom'; end if;
  p_name := btrim(coalesce(p_name, ''));
  if exists (select 1 from quiz_player_keys where code = p_code and uid = p_uid) then
    if not exists (select 1 from quiz_player_keys where code = p_code and uid = p_uid and key = p_key) then return 'bad'; end if;
    select * into pl from quiz_players where code = p_code and uid = p_uid;
    if pl.left_at is null then return 'ok'; end if;
  end if;
  if char_length(p_name) < 1 or char_length(p_name) > 30 or length(p_key) < 16 then return 'bad'; end if;
  if p_g < 0 or p_g >= jsonb_array_length(r.meta->'groups') then return 'bad'; end if;
  mx := coalesce((r.meta->>'max')::int, 4);
  perform pg_advisory_xact_lock(hashtext('quiz' || p_code));
  select count(*) into n from quiz_players where code = p_code and g = p_g and left_at is null;
  if n >= mx then return 'full'; end if;
  if pl.uid is not null then
    update quiz_players set left_at = null, g = p_g, name = p_name where code = p_code and uid = p_uid;
  else
    insert into quiz_players(code, uid, name, g) values (p_code, p_uid, p_name, p_g);
    insert into quiz_player_keys(code, uid, key) values (p_code, p_uid, p_key);
  end if;
  return 'ok';
end $$;

-- انتقال لاعب إلى مجموعة أخرى (قبل بدء المسابقة فقط)
create or replace function public.quiz_move(p_code text, p_uid text, p_key text, p_g int) returns text
language plpgsql security definer set search_path = public as $$
declare r quiz_rooms; n int; mx int;
begin
  if not exists (select 1 from quiz_player_keys where code = p_code and uid = p_uid and key = p_key) then return 'bad'; end if;
  select * into r from quiz_rooms where code = p_code;
  if r.state->>'phase' is distinct from 'lobby' then return 'closed'; end if;
  if p_g < 0 or p_g >= jsonb_array_length(r.meta->'groups') then return 'bad'; end if;
  mx := coalesce((r.meta->>'max')::int, 4);
  perform pg_advisory_xact_lock(hashtext('quiz' || p_code));
  select count(*) into n from quiz_players where code = p_code and g = p_g and left_at is null and uid <> p_uid;
  if n >= mx then return 'full'; end if;
  update quiz_players set g = p_g where code = p_code and uid = p_uid and left_at is null;
  if not found then return 'bad'; end if;
  return 'ok';
end $$;

-- خروج لاعب من المسابقة
create or replace function public.quiz_leave(p_code text, p_uid text, p_key text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from quiz_player_keys where code = p_code and uid = p_uid and key = p_key) then return 'bad'; end if;
  update quiz_players set left_at = now() where code = p_code and uid = p_uid and left_at is null;
  return 'ok';
end $$;

-- إجابة لاعب: مرة واحدة، أثناء السؤال الحالي فقط، وقبل انتهاء الوقت، ولمن لم يخرج
create or replace function public.quiz_answer(p_code text, p_uid text, p_key text, p_pos int, p_k int) returns text
language plpgsql security definer set search_path = public as $$
declare r quiz_rooms; t int;
begin
  if not exists (select 1 from quiz_player_keys where code = p_code and uid = p_uid and key = p_key) then return 'bad'; end if;
  if exists (select 1 from quiz_players where code = p_code and uid = p_uid and left_at is not null) then return 'left'; end if;
  if p_k < 0 or p_k > 3 then return 'bad'; end if;
  select * into r from quiz_rooms where code = p_code;
  if r.state->>'phase' is distinct from 'question' or (r.state->>'i')::int <> p_pos then return 'closed'; end if;
  t := coalesce((r.meta->>'timer')::int, 0);
  if t > 0 and (r.state->>'t0') is not null
     and quiz_now() > (r.state->>'t0')::bigint + t * 1000 + 2000 then
    return 'late';
  end if;
  insert into quiz_answers(code, pos, uid, k) values (p_code, p_pos, p_uid, p_k) on conflict do nothing;
  if not found then return 'dup'; end if;
  return 'ok';
end $$;

grant execute on function public.quiz_admin_login(text) to anon, authenticated;
grant execute on function public.quiz_admin_set_open(text, boolean) to anon, authenticated;
grant execute on function public.quiz_admin_change_password(text, text) to anon, authenticated;
grant execute on function public.quiz_admin_sets(text) to anon, authenticated;
grant execute on function public.quiz_admin_save_set(text, int, text, jsonb, boolean, int) to anon, authenticated;
grant execute on function public.quiz_admin_delete_set(text, int) to anon, authenticated;
grant execute on function public.quiz_admin_report(text, timestamptz, timestamptz) to anon, authenticated;
grant execute on function public.quiz_admin_purge(text, timestamptz) to anon, authenticated;
grant execute on function public.quiz_info() to anon, authenticated;
grant execute on function public.quiz_set_questions(int) to anon, authenticated;
grant execute on function public.quiz_create(text, text, jsonb, jsonb) to anon, authenticated;
grant execute on function public.quiz_join(text, text, text, text, int) to anon, authenticated;
grant execute on function public.quiz_move(text, text, text, int) to anon, authenticated;
grant execute on function public.quiz_leave(text, text, text) to anon, authenticated;
grant execute on function public.quiz_answer(text, text, text, int, int) to anon, authenticated;
