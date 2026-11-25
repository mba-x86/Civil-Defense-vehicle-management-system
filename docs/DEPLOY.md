# تنصيب النظام على سيرفر المكتب

النظام كامل بيشتغل على جهاز واحد بالمكتب: قاعدة البيانات (PostgreSQL 17)، والتطبيق، والنسخ الاحتياطي.
**الكل بيدخل من رابط عام واحد بـHTTPS** عبر Cloudflare Tunnel، ومحمي بـCloudflare Access. الرابط ما بيفتح أي بورت على الراوتر.
وإذا انقطع الإنترنت، في **طريق طوارئ** من داخل المكتب (القسم 6).

## 1. الجهاز
- **النظام:** Ubuntu Server 24.04 أو 26.04 LTS، بدون واجهة رسومية. فعّل OpenSSH أثناء التنصيب.
- **المواصفات:** 8GB رام كحد أدنى (16GB أفضل)، وSSD بسعة 256GB أو أكثر، وشبكة سلكية.
- **الـBIOS:** فعّل «Restore on AC Power Loss → Power On» عشان يرجع يشتغل لحاله بعد انقطاع الكهرباء، وحط كلمة سر للـBIOS، وعطّل الإقلاع من USB. وركّب UPS.
- **اسم الجهاز:** `sudo hostnamectl set-hostname cdvms-server`

## 2. الرابط العام (قبل التنصيب)
بتحتاج دومين مضاف على حساب Cloudflare (الحساب مجاني).
1. Cloudflare → **Zero Trust → Networks → Tunnels → Create a tunnel** → اختار Cloudflared → سمّه `cdvms`.
2. انسخ الـ**token**: النص الطويل اللي بعد `--token` بأمر التنصيب اللي بيطلعلك. ما بتحتاج تنفّذ الأمر نفسه.
3. **Public Hostname:** اختار الدومين الفرعي (مثلاً `cdvms.example.ps`)، وبالـService حط `HTTP` والـURL `app:3000`.

## 3. حماية الرابط بـCloudflare Access (ضروري)
قبل ما تظهر صفحة الدخول للنظام، Cloudflare بيطلب من المستخدم إيميله، وبيبعتله عليه رمز. وما بيقبل إلا الإيميلات اللي إنت بتحددها.
يعني اللي بيعرف الرابط وما إله إيميل مسموح، ما بيوصل حتى لصفحة الدخول. مجاني لحد 50 مستخدم.
1. Zero Trust → **Access → Applications → Add an application → Self-hosted**.
2. **Application domain:** نفس الرابط العام (`cdvms.example.ps`). **Session duration:** شهر واحد، عشان ما يطلب الرمز كل يوم.
3. **Policy:** Action = **Allow**، و Include = **Emails**: إيميلات المستخدمين واحد واحد. أو **Emails ending in** إذا عندكم دومين بريد رسمي.
4. **Login methods:** فعّل **One-time PIN**.

لما تضيف مستخدم جديد على النظام، ضيف إيميله هون كمان.

## 4. التنصيب (مرة واحدة)
```bash
sudo apt update && sudo apt full-upgrade -y && sudo apt install -y git
sudo git clone -b local-server https://github.com/mba-x86/Civil-Defense-vehicle-management-system.git /opt/cdvms
cd /opt/cdvms
sudo ./deploy/install.sh
```
السكربت بيثبّت Docker، وبيطلب:
- بريد وكلمة سر مدير النظام داخل التطبيق: خليها مختلفة عن كلمة سر السيرفر.
- الـtoken من القسم 2: إذا ما جهّزته لسا، اضغط Enter وضيفه بعدين (تحت).

كل كلمات السر الثانية بتتولّد لحالها في `/opt/cdvms/.env` (صلاحيات 600). كل الخدمات بتشتغل لحالها مع تشغيل الجهاز.
بعدها افتح الرابط العام من أي جهاز.

**إضافة الـtoken بعد التنصيب:**
```bash
sudo nano /opt/cdvms/.env
#   CLOUDFLARE_TUNNEL_TOKEN='<الـtoken>'
#   COMPOSE_PROFILES='tunnel'
cd /opt/cdvms && sudo docker compose up -d
```

## 5. نقل البيانات من Supabase (مرة واحدة)
من لوحة Supabase: **Connect → Session pooler** وانسخ رابط الاتصال. كلمة سر القاعدة موجودة في **Project Settings → Database**.
```bash
cd /opt/cdvms
sudo SUPABASE_DB_URL='postgresql://postgres.gwbffifywvrtprhxxbqh:<كلمة السر>@<host>:5432/postgres' ./deploy/import-supabase.sh
```
السكربت بيستبدل البيانات المحلية بكل بيانات السحابة: المركبات، والكتب، والصيانة، والورشات، والحسابات. كلمات مرور المستخدمين بتضل نفسها.

## 6. طريق الطوارئ (بدون إنترنت)
إذا انقطع الإنترنت بالمكتب، الرابط العام بيوقف. بس النظام بيضل شغال على السيرفر، وبتقدر تفتحه من داخل المكتب على:
`https://cdvms-server.local/`
الاتصال مشفّر بشهادة خاصة بالسيرفر، فلازم الجهاز يثق فيها. **ثبّتها مسبقاً على جهاز أو جهازين بس**، مثل جهاز مدير النظام، مش على كل الأجهزة.
نزّل الشهادة من: `http://cdvms-server.local/ca.crt`
- **Windows:** افتح الملف → Install Certificate → Local Machine → «Place all certificates in the following store» → **Trusted Root Certification Authorities** → Finish. وبعدها أعد فتح المتصفح.
- **Android:** الإعدادات → الأمان → التشفير وبيانات الاعتماد → تثبيت شهادة → **شهادة CA** → اختار الملف.
- **iPhone:** افتح الرابط بـSafari واسمح بالتنزيل → الإعدادات → «تم تنزيل ملف التعريف» → تثبيت. وبعدها: الإعدادات → عام → حول → إعدادات ثقة الشهادات → فعّل «CDVMS Local CA».
- **macOS:** افتح الملف → Keychain «System» → افتح الشهادة → Trust → Always Trust.

## 7. التشغيل اليومي
| المهمة | الأمر (من `/opt/cdvms`) |
|---|---|
| الحالة | `sudo docker compose ps` |
| السجلات | `sudo docker compose logs -f app` |
| إعادة التشغيل | `sudo docker compose restart app` |
| التحديث لنسخة جديدة | `sudo git pull && sudo docker compose up -d --build` |
| نسخة احتياطية الآن | `sudo docker compose exec backup bash /backup.sh now` |
| الاسترجاع من نسخة | `sudo ./deploy/restore.sh backups/<المجلد>` |

## 8. النسخ الاحتياطي
- **يومياً** الساعة 2:00 فجراً: بتنعمل نسخة من القاعدة (`cdvms.dump`) وأرشيف لملفات الكتب (`files.tar.gz`) في `/opt/cdvms/backups/<التاريخ>`. النسخ الأقدم من 30 يوم بتنحذف.
- **شهرياً** يوم 1 الساعة 3:00 فجراً: بتنعمل نسخة جديدة، وبتنسخ مع كل النسخ اليومية وملف الإعدادات على هارد USB. على الـUSB بتضل آخر 12 شهر. إذا الجهاز كان مطفي يوم 1، بينسخ أول ما يشتغل.

**تجهيز هارد الـUSB (مرة واحدة، وبيمسح كل اللي عليه):**
```bash
lsblk                                   # اعرف اسم الهارد، مثلاً sdb
sudo mkfs.ext4 -L CDVMS-BACKUP /dev/sdb1
```
خلّي الهارد موصول بالسيرفر دائماً. للتجربة الآن: `sudo systemctl start cdvms-usb-backup`، وبعدها `journalctl -u cdvms-usb-backup -n 20`.
الهارد فيه نسخة كاملة من البيانات وكلمات سر السيرفر، فخليه مقفول عليه مع الجهاز.

## 9. الأمان
- **الرابط العام** محمي بطبقتين: Cloudflare Access (رمز على الإيميل)، وبعدها تسجيل الدخول للنظام.
- **القاعدة** غير مكشوفة على الشبكة. التطبيق بيتصل فيها بمستخدم محدود الصلاحيات (`cdvms_app`)، وكل الصلاحيات مفروضة بالـRLS داخل القاعدة.
- **التحديثات الأمنية** للنظام بتنزل تلقائياً (`unattended-upgrades`).
- **الجدار الناري:** المنشور على الشبكة بس 80 و443 (للطوارئ داخل المكتب). الرابط العام ما بيحتاج أي بورت مفتوح.
  ```bash
  sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw enable
  ```
