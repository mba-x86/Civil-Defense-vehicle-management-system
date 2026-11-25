# تنصيب النظام على سيرفر محلي (Mini PC)

كل شيء على جهاز واحد: قاعدة البيانات (PostgreSQL 17)، والتطبيق، والنسخ الاحتياطي اليومي. لا يحتاج إنترنت ليعمل داخل الشبكة.

## 1. الجهاز
- **النظام:** Ubuntu Server 24.04 أو 26.04 LTS، بدون واجهة رسومية. فعّل OpenSSH أثناء التنصيب.
- **المواصفات:** 8GB رام كحد أدنى (16GB أفضل)، SSD بسعة 256GB أو أكثر، شبكة سلكية.
- **الـBIOS:** فعّل «Restore on AC Power Loss → Power On» عشان يرجع يشتغل لحاله بعد انقطاع الكهرباء، وركّب UPS.
- **اسم الجهاز:** `sudo hostnamectl set-hostname cdvms-server`. الأجهزة بتوصله بالاسم `cdvms-server.local`، فما في داعي لـIP ثابت.

## 2. التنصيب (مرة واحدة)
```bash
sudo apt update && sudo apt full-upgrade -y && sudo apt install -y git unattended-upgrades
git clone -b local-server https://github.com/mba-x86/Civil-Defense-vehicle-management-system.git /opt/cdvms
cd /opt/cdvms
sudo ./deploy/install.sh
```
السكربت بيثبّت Docker، وبيطلب بريد وكلمة مرور مدير النظام، وبيولّد كل كلمات السر في `.env` (صلاحيات 600)، وبيشغّل النظام.
بعدها افتح من أي جهاز على نفس الشبكة: `https://cdvms-server.local/` (بعد تثبيت الشهادة، الخطوة التالية).

## 2.1 الشهادة على كل جهاز بالمكتب (مرة واحدة لكل جهاز)
الاتصال داخل المكتب مشفّر بشهادة خاصة بالسيرفر. كل جهاز لازم يثق فيها مرة وحدة، وإلا المتصفح بيعطي تحذير.
نزّل الشهادة من: `http://cdvms-server.local/ca.crt`
- **Windows:** افتح الملف → Install Certificate → Local Machine → «Place all certificates in the following store» → **Trusted Root Certification Authorities** → Finish. أعد فتح المتصفح.
- **Android:** الإعدادات → الأمان → التشفير وبيانات الاعتماد → تثبيت شهادة → **شهادة CA** → اختر الملف.
- **iPhone:** افتح الرابط بـSafari → اسمح بالتنزيل → الإعدادات → «تم تنزيل ملف التعريف» → تثبيت. بعدها: الإعدادات → عام → حول → إعدادات ثقة الشهادات → فعّل «CDVMS Local CA».
- **macOS:** افتح الملف → Keychain «System» → افتح الشهادة → Trust → Always Trust.

الأجهزة اللي بتدخل من الرابط العام (القسم 6) ما بتحتاج هالخطوة.

الخدمات بتشتغل لحالها مع تشغيل الجهاز (`restart: unless-stopped` + خدمة Docker مفعّلة).

## 3. نقل البيانات من Supabase (مرة واحدة)
من لوحة Supabase: **Connect → Session pooler** وانسخ رابط الاتصال، وكلمة سر القاعدة من **Project Settings → Database**.
```bash
cd /opt/cdvms
sudo SUPABASE_DB_URL='postgresql://postgres.gwbffifywvrtprhxxbqh:<كلمة السر>@<host>:5432/postgres' ./deploy/import-supabase.sh
```
بيستبدل البيانات المحلية بكل بيانات السحابة (المركبات، الكتب، الصيانة، الورشات، الحسابات). كلمات مرور المستخدمين بتضل نفسها.

## 4. التشغيل اليومي
| المهمة | الأمر (من `/opt/cdvms`) |
|---|---|
| الحالة | `sudo docker compose ps` |
| السجلات | `sudo docker compose logs -f app` |
| إعادة التشغيل | `sudo docker compose restart app` |
| التحديث لنسخة جديدة | `sudo git pull && sudo docker compose up -d --build` |
| نسخة احتياطية الآن | `sudo docker compose exec backup bash /backup.sh now` |
| الاسترجاع من نسخة | `sudo ./deploy/restore.sh backups/<المجلد>` |

## 5. النسخ الاحتياطي
- **يومياً** الساعة 2:00 فجراً: نسخة من القاعدة (`cdvms.dump`) وأرشيف لملفات الكتب (`files.tar.gz`) في `/opt/cdvms/backups/<التاريخ>`. بتنحذف النسخ الأقدم من 30 يوم.
- **شهرياً** يوم 1 الساعة 3:00 فجراً: نسخة جديدة بتنعمل وبتنسخ مع كل النسخ اليومية وملف الإعدادات على هارد USB. على الـUSB بتضل آخر 12 شهر. إذا الجهاز كان مطفي يوم 1، النسخ بيصير أول ما يشتغل.

**تجهيز هارد الـUSB (مرة واحدة، بيمسح كل اللي عليه):**
```bash
lsblk                                   # اعرف اسم الهارد، مثلاً sdb
sudo mkfs.ext4 -L CDVMS-BACKUP /dev/sdb1
```
خلّي الهارد موصول بالسيرفر دائماً. للتجربة الآن: `sudo systemctl start cdvms-usb-backup` ثم `journalctl -u cdvms-usb-backup -n 20`.
- الهارد فيه نسخة كاملة من البيانات وكلمات سر السيرفر: خليه مقفول عليه مع الجهاز.

## 6. الرابط العام (Cloudflare Tunnel)
بيعطي النظام رابط HTTPS عام (مثلاً `https://cdvms.example.ps`) لمدراء الوحدات بباقي المحافظات، بدون فتح أي بورت على الراوتر. بتحتاج دومين مضاف على حساب Cloudflare مجاني.
1. Cloudflare → **Zero Trust → Networks → Tunnels → Create a tunnel** → Cloudflared → سمّه `cdvms`.
2. انسخ الـ**token** من أمر التنصيب اللي بيطلع (النص الطويل بعد `--token`).
3. **Public Hostname:** الدومين الفرعي (مثلاً `cdvms`)، Service: `HTTP` و URL: `app:3000`.
4. على السيرفر، عدّل `.env`:
   ```bash
   sudo nano /opt/cdvms/.env
   # CLOUDFLARE_TUNNEL_TOKEN=<الـtoken>
   # COMPOSE_PROFILES=tunnel
   cd /opt/cdvms && sudo docker compose up -d
   ```
5. افتح الرابط العام من الجوال على بيانات الهاتف (مش على شبكة المكتب) للتجربة.

**مستحسن:** Cloudflare → Security → WAF → **Rate limiting rule** على المسار `/login`، مثلاً 10 طلبات بالدقيقة لكل IP، عشان تحمي من تخمين كلمات السر.

## 7. الأمان
- القاعدة غير مكشوفة على الشبكة؛ التطبيق بيتصل بمستخدم محدود الصلاحيات (`cdvms_app`) وكل الصلاحيات مفروضة بالـRLS داخل القاعدة.
- التحديثات الأمنية للنظام بتنزل تلقائياً (`unattended-upgrades`).
- جدار ناري:
  ```bash
  sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw enable
  ```
  ملاحظة: Docker بيفتح البورتات المنشورة بغض النظر عن ufw؛ هذا مقبول هون لأن المنشور بس 80 و443 (Caddy).
