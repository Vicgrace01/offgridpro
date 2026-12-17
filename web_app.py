# web_app.py
from flask import Flask, render_template, request, jsonify, redirect, url_for, session
from flask_socketio import SocketIO, emit
from flask_login import LoginManager, UserMixin, login_user, login_required, logout_user, current_user
import sqlite3
import bcrypt
import json
import random
import re
from datetime import datetime, timedelta
import os

from pathlib import Path
import urllib.request
import urllib.error
import uuid
import time
import math
app = Flask(__name__)
app.secret_key = 'offgridpro_super_secret_key_2026'
socketio = SocketIO(app, cors_allowed_origins="*")

# Login Manager
login_manager = LoginManager()
login_manager.init_app(app)
login_manager.login_view = 'login'

DB_PATH = 'offgridpro.db'

# OffGridPro interactive experience configuration. Keep browser keys separate from
# server secrets; the Google Maps browser key must be restricted by HTTP referrer.
def _load_local_env_file():
    env_path = Path(__file__).resolve().parent / ".env"
    if not env_path.is_file():
        return
    try:
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key, value = key.strip(), value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value
    except OSError:
        pass

_load_local_env_file()
GOOGLE_MAPS_API_KEY = os.getenv("GOOGLE_MAPS_API_KEY", "")
GOOGLE_MAPS_MAP_ID = os.getenv("GOOGLE_MAPS_MAP_ID", "DEMO_MAP_ID")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-6.2-sol")

_NODE_AI_COMPONENTS = {
    "housing": ("OffGridPro Producer / Receiver enclosure concept", "The assembled product photographs are OffGridPro industrial design concepts with a serviceable internal DIN-rail architecture. They are not production CAD or certified enclosure specifications."),
    "meter": ("Eastron SDM18-M energy meter reference candidate", "A single-phase 1P2W DIN-rail meter reference with RS485 Modbus RTU and bidirectional energy measurement. The source-side or receiver-side metering arrangement and final ranges require engineering confirmation."),
    "controller": ("WAGO PFC200 750-8212 industrial controller reference candidate", "An industrial controller reference with Ethernet and RS-232/RS-485 communications. Final field I/O modules, isolation, control logic and integration design remain to be selected."),
    "switch": ("Schneider Electric Acti9 iCT A9C20842 contactor reference", "The pictured product is a 2-pole modular contactor reference. Its published example has 40 A contacts and a 220-240 V AC coil; do not assume this is the final OffGridPro switching device or that its rating suits a particular site."),
    "protection": ("Schneider Electric Acti9 iCV40N protection-family reference", "The displayed photo is one A9DE3625 example (1P+N, 25 A, C curve, 6 kA, 30 mA AC type). This is not a selected production protection device. Current, breaking capacity, residual-current type, pole configuration and coordination are site-specific engineering decisions."),
    "power": ("Phoenix Contact STEP-PS 2868651 power supply reference", "The displayed STEP-PS candidate provides 24 V DC at 2.5 A. It is a reference for the low-voltage control-power stage; final selection follows the measured load, thermal and isolation requirements."),
    "comms": ("Teltonika RUT200 cluster-edge gateway reference", "The RUT200 is shown as an optional external cellular/Wi-Fi/Ethernet backhaul gateway for a local cluster. It is not automatically installed inside every producer or receiver enclosure."),
    "terminals": ("DIN-rail terminal and field interface", "Terminal blocks organise control, sensing and approved connection interfaces. Signal and power terminals must be selected separately for conductor size, voltage, current, temperature and protection requirements."),
}

_NETWORK_AI_RATE = {}

def _group_registered_locations(minimum_participants=3):
    """Return approximate area clusters only; never return individual registrations."""
    conn = get_db()
    try:
        rows = conn.execute("""
            SELECT type, location, location_label, location_lat, location_lng
            FROM users
            WHERE location_share = 1
              AND location_lat IS NOT NULL
              AND location_lng IS NOT NULL
        """).fetchall()
    finally:
        conn.close()

    buckets = {}
    for row in rows:
        try:
            lat = float(row["location_lat"])
            lng = float(row["location_lng"])
        except (TypeError, ValueError):
            continue
        if not (-90 <= lat <= 90 and -180 <= lng <= 180):
            continue
        # A 0.01-degree grid is approximately neighbourhood scale in Nigeria.
        cell = (round(lat, 2), round(lng, 2))
        bucket = buckets.setdefault(cell, {
            "lat_sum": 0.0, "lng_sum": 0.0, "total": 0,
            "consumers": 0, "producers": 0, "labels": {}
        })
        bucket["lat_sum"] += lat
        bucket["lng_sum"] += lng
        bucket["total"] += 1
        role = (row["type"] or "").strip().lower()
        if role == "consumer":
            bucket["consumers"] += 1
        elif role == "producer":
            bucket["producers"] += 1
        label = (row["location_label"] or row["location"] or "Local area").strip()
        label = label[:120] or "Local area"
        bucket["labels"][label] = bucket["labels"].get(label, 0) + 1

    clusters = []
    for (cell_lat, cell_lng), bucket in buckets.items():
        total = bucket["total"]
        if total < minimum_participants:
            continue
        area = sorted(bucket["labels"].items(), key=lambda pair: pair[1], reverse=True)[0][0]
        consumers = bucket["consumers"]
        producers = bucket["producers"]
        if consumers > producers:
            signal = "demand_led"
        elif producers > consumers:
            signal = "supply_led"
        else:
            signal = "balanced"
        balance = (2.0 * min(consumers, producers) / total) if total else 0.0
        volume_score = min(total / 20.0, 1.0)
        opportunity_score = round((balance * 60.0) + (volume_score * 40.0))
        if consumers > producers:
            gap = "More solar producers needed"
        elif producers > consumers:
            gap = "More power users needed"
        else:
            gap = "Two-sided interest"
        priority_band = "strong" if opportunity_score >= 75 else ("developing" if opportunity_score >= 45 else "early")
        clusters.append({
            "lat": round(bucket["lat_sum"] / total, 2),
            "lng": round(bucket["lng_sum"] / total, 2),
            "area": area,
            "total": total,
            "consumers": consumers,
            "producers": producers,
            "signal": signal,
            "opportunity_score": opportunity_score,
            "priority_band": priority_band,
            "gap": gap,
        })
    clusters.sort(key=lambda item: (item["opportunity_score"], item["total"]), reverse=True)
    return clusters


def _cluster_summary(clusters):
    return {
        "clusters": clusters,
        "mapped_participants": sum(item["total"] for item in clusters),
        "consumer_interest": sum(item["consumers"] for item in clusters),
        "producer_interest": sum(item["producers"] for item in clusters),
        "updated_at": datetime.now().isoformat(timespec="seconds"),
    }


@app.route("/api/network/clusters")
def public_network_clusters():
    # Public map only exposes groups with at least three participants.
    return jsonify(_cluster_summary(_group_registered_locations(minimum_participants=3)))


@app.route("/admin/network-map")
@login_required
def admin_network_map():
    if current_user.role != "admin":
        return "Access denied", 403
    return render_template(
        "admin_network_map.html",
        maps_api_key=GOOGLE_MAPS_API_KEY,
        maps_map_id=GOOGLE_MAPS_MAP_ID,
    )


@app.route("/api/admin/network/clusters")
@login_required
def admin_network_clusters():
    if current_user.role != "admin":
        return jsonify({"error": "Access denied"}), 403
    return jsonify(_cluster_summary(_group_registered_locations(minimum_participants=1)))


@app.route("/api/node/explain", methods=["POST"])
def explain_node_component():
    if not OPENAI_API_KEY:
        return jsonify({"error": "The AI node guide is not configured yet. Use the component pop-up or contact the OffGridPro team."}), 503

    data = request.get_json(silent=True) or {}
    question = str(data.get("question", "")).strip()[:800]
    component = str(data.get("component", "general")).strip().lower()
    variant = str(data.get("variant", "producer")).strip().lower()
    if not question:
        return jsonify({"error": "Enter a question about the node first."}), 400

    now = time.time()
    ip = request.remote_addr or "unknown"
    recent = [stamp for stamp in _NETWORK_AI_RATE.get(ip, []) if now - stamp < 60]
    if len(recent) >= 5:
        _NETWORK_AI_RATE[ip] = recent
        return jsonify({"error": "Please pause briefly before asking another question."}), 429
    recent.append(now)
    _NETWORK_AI_RATE[ip] = recent

    component_name, component_function = _NODE_AI_COMPONENTS.get(
        component, ("OffGridPro smart node", "A controlled local energy node that combines measurement, local control, protection and communication with the OffGridPro platform.")
    )
    instructions = (
        "You are the OffGridPro Node Guide. Explain the selected functional block and how it works with the other parts of the OffGridPro smart node. "
        "Be clear, technically literate and concise. Use the supplied architecture facts and clearly distinguish reference candidates from final production selections. Do not invent component models, voltage/current ratings, "
        "sensor accuracy, wiring terminals or certification status. Do not provide step-by-step electrical installation or wiring instructions. If a question asks for an "
        "unpublished specification, say it is defined by the validated production design. Explain the relationship between the node's local hardware role and the software "
        "platform. Encourage contacting the engineering team for site-specific or safety-critical details."
    )
    user_input = (
        f"Selected node variant: {variant}\n"
        f"Selected component: {component_name}\n"
        f"Documented functional description: {component_function}\n"
        "System context: OffGridPro pairs a producer-side node and a receiver-side node in its current controlled topology. The nodes measure activity, apply local "
        "control/protection logic and communicate with the platform. The software coordinates onboarding, local supply-and-demand matching, pricing rules, records and "
        "settlement workflow. Physical transfer is through a site-designed private low-voltage AC connection downstream of the producer's inverter; do not imply direct "
        "solar-panel DC sharing between properties.\n"
        f"User question: {question}"
    )
    payload = {
        "model": OPENAI_MODEL,
        "instructions": instructions,
        "input": user_input,
        "max_output_tokens": 500,
    }
    api_request = urllib.request.Request(
        "https://api.openai.com/v1/responses",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {OPENAI_API_KEY}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(api_request, timeout=25) as response:
            result = json.loads(response.read().decode("utf-8"))
        answer = (result.get("output_text") or "").strip()
        if not answer:
            for item in result.get("output", []):
                if item.get("type") != "message":
                    continue
                for block in item.get("content", []):
                    if block.get("type") == "output_text":
                        answer += block.get("text", "")
        answer = answer.strip()
        if not answer:
            return jsonify({"error": "The AI guide returned an empty explanation. Please try again."}), 502
        return jsonify({"response": answer[:5000]})
    except urllib.error.HTTPError as exc:
        # Do not return provider response bodies or credentials to the browser.
        app.logger.warning("OffGridPro node guide provider returned HTTP %s", exc.code)
        return jsonify({"error": "The AI guide is temporarily unavailable. Please try again or contact our team."}), 502
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        app.logger.warning("OffGridPro node guide connection error: %s", type(exc).__name__)
        return jsonify({"error": "The AI guide could not be reached. Please try again."}), 502


# ==============================
# Database helpers
# ==============================

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db()
    # Users table (profiles)
    conn.execute('''
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            name TEXT,
            type TEXT,
            location TEXT,
            capacity TEXT,
            excess TEXT,
            phone TEXT,
            business TEXT
        )
    ''')
    # Location fields are added safely for existing SQLite installations.
    existing_user_columns = {row[1] for row in conn.execute("PRAGMA table_info(users)").fetchall()}
    location_columns = {
        "location_lat": "REAL",
        "location_lng": "REAL",
        "location_label": "TEXT",
        "location_share": "INTEGER NOT NULL DEFAULT 0",
    }
    for column_name, column_type in location_columns.items():
        if column_name not in existing_user_columns:
            conn.execute(f"ALTER TABLE users ADD COLUMN {column_name} {column_type}")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_users_location_share ON users(location_share, location_lat, location_lng)")

    # Accounts table (login)
    conn.execute('''
        CREATE TABLE IF NOT EXISTS accounts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT UNIQUE,
            email TEXT UNIQUE,
            password_hash TEXT,
            role TEXT CHECK(role IN ('admin','producer','consumer'))
        )
    ''')
    # Trades table
    conn.execute('''
        CREATE TABLE IF NOT EXISTS trades (
            id TEXT PRIMARY KEY,
            producer TEXT,
            consumer TEXT,
            watt_hours REAL,
            kwh REAL,
            price_per_kwh REAL,
            total_price REAL,
            status TEXT,
            created_at TEXT,
            blockchain_tx TEXT,
            sms_sent INTEGER DEFAULT 0
        )
    ''')
    # OFFGRIDPRO_PRICING_SCHEMA_V1
    # OffGridPro configurable pricing architecture. No tariffs or percentages are pre-seeded.
    existing_user_columns = {row[1] for row in conn.execute("PRAGMA table_info(users)").fetchall()}
    if "participant_tier" not in existing_user_columns:
        conn.execute("ALTER TABLE users ADD COLUMN participant_tier TEXT NOT NULL DEFAULT 'unassigned'")
    conn.execute("UPDATE users SET participant_tier='bronze' WHERE lower(type)='consumer' AND (participant_tier IS NULL OR participant_tier='')")
    conn.execute("UPDATE users SET participant_tier='unassigned' WHERE lower(type)='producer' AND (participant_tier IS NULL OR participant_tier='')")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS pricing_rules (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            rule_name TEXT NOT NULL,
            cluster_key TEXT NOT NULL DEFAULT '*',
            producer_tier TEXT NOT NULL DEFAULT 'all',
            consumer_tier TEXT NOT NULL DEFAULT 'all',
            energy_mode TEXT NOT NULL DEFAULT 'direct_solar',
            pricing_mode TEXT NOT NULL DEFAULT 'cluster',
            disco_name TEXT,
            disco_band TEXT,
            disco_reference_rate REAL,
            customer_rate_per_kwh REAL,
            producer_share_pct REAL,
            platform_share_pct REAL,
            other_fee_pct REAL,
            service_fee_per_kwh REAL,
            storage_premium_per_kwh REAL,
            time_window_start TEXT,
            time_window_end TEXT,
            effective_from TEXT,
            effective_until TEXT,
            active INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL
        )
    """)
    conn.execute("CREATE INDEX IF NOT EXISTS idx_pricing_rules_match ON pricing_rules(active, cluster_key, producer_tier, consumer_tier, energy_mode)")

    existing_trade_columns = {row[1] for row in conn.execute("PRAGMA table_info(trades)").fetchall()}
    trade_migrations = {
        "pricing_rule_id": "INTEGER",
        "disco_reference_rate": "REAL",
        "base_customer_rate": "REAL",
        "service_fee_per_kwh": "REAL",
        "storage_premium_per_kwh": "REAL",
        "producer_share_pct": "REAL",
        "platform_share_pct": "REAL",
        "other_fee_pct": "REAL",
        "energy_mode": "TEXT",
        "producer_payout": "REAL",
        "platform_fee": "REAL",
        "other_fee": "REAL",
    }
    for column_name, column_type in trade_migrations.items():
        if column_name not in existing_trade_columns:
            conn.execute(f"ALTER TABLE trades ADD COLUMN {column_name} {column_type}")

    # Blockchain ledger
    conn.execute('''
        CREATE TABLE IF NOT EXISTS blockchain (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            trade_id TEXT,
            tx_hash TEXT,
            block INTEGER,
            amount REAL,
            timestamp TEXT,
            status TEXT
        )
    ''')
    conn.commit()

    # Define default users
    default_users = [
        ('mr_ade', 'Mr. Adebayo', 'producer', 'Awkunanaw, Enugu', '5kW', '4.5kWh', '+2348012345678', ''),
        ('mama_bose', 'Mama Bose', 'consumer', 'Awkunanaw, Enugu', '', '', '+2348087654321', 'Shop'),
        ('chief_okonkwo', 'Chief Okonkwo', 'producer', 'GRA, Enugu', '7kW', '6.2kWh', '+2348091122334', ''),
        ('mr_emeka', 'Mr. Emeka', 'consumer', 'GRA, Enugu', '', '', '+2348065544332', 'Phone Center'),
        ('dr_nwachukwu', 'Dr. Nwachukwu', 'producer', 'Independence Layout, Enugu', '6kW', '5.0kWh', '+2348039876543', ''),
        ('mrs_obi', 'Mrs. Obi', 'consumer', 'Independence Layout, Enugu', '', '', '+2348074567890', 'Restaurant'),
        ('mr_okafor', 'Mr. Okafor', 'producer', 'New Haven, Enugu', '5kW', '3.8kWh', '+2348012345679', ''),
        ('mrs_amadi', 'Mrs. Amadi', 'consumer', 'New Haven, Enugu', '', '', '+2348056789012', 'Cold Room')
    ]

    # Insert default users if table is empty
    cur = conn.execute("SELECT COUNT(*) FROM users")
    if cur.fetchone()[0] == 0:
        conn.executemany('''
            INSERT INTO users (id, name, type, location, capacity, excess, phone, business)
            VALUES (?,?,?,?,?,?,?,?)
        ''', default_users)

    # Insert admin account if not exists
    cur = conn.execute("SELECT COUNT(*) FROM accounts WHERE email = 'admin@offgridpro.com'")
    if cur.fetchone()[0] == 0:
        admin_pw = bcrypt.hashpw('admin123'.encode('utf-8'), bcrypt.gensalt())
        conn.execute("INSERT INTO accounts (user_id, email, password_hash, role) VALUES (?,?,?,?)",
                     ('admin', 'admin@offgridpro.com', admin_pw, 'admin'))

    # Insert default producer/consumer accounts (password = 'password123')
    for user in default_users:
        if user[2] in ('producer','consumer'):
            email = f"{user[0]}@offgridpro.com"
            cur = conn.execute("SELECT COUNT(*) FROM accounts WHERE email = ?", (email,))
            if cur.fetchone()[0] == 0:
                pw = bcrypt.hashpw('password123'.encode('utf-8'), bcrypt.gensalt())
                conn.execute("INSERT INTO accounts (user_id, email, password_hash, role) VALUES (?,?,?,?)",
                             (user[0], email, pw, user[2]))

    conn.commit()
    conn.close()

# ==============================
# User class for Flask-Login
# ==============================

class User(UserMixin):
    def __init__(self, id, user_id, email, role):
        self.id = id
        self.user_id = user_id
        self.email = email
        self.role = role

@login_manager.user_loader
def load_user(user_id):
    conn = get_db()
    user = conn.execute("SELECT * FROM accounts WHERE id = ?", (user_id,)).fetchone()
    conn.close()
    if user:
        return User(user['id'], user['user_id'], user['email'], user['role'])
    return None

# ==============================
# Helper functions
# ==============================

def get_user_location(user_id):
    loc_map = {
        'Awkunanaw': (6.4400, 7.5000),
        'Asata': (6.4450, 7.4900),
        'Ogui': (6.4550, 7.4950),
        'Uwani': (6.4350, 7.4850),
        'New Haven': (6.4650, 7.5050),
        'Independence Layout': (6.4500, 7.5100),
        'GRA': (6.4600, 7.4800),
        'Abakpa': (6.4700, 7.5200),
        'Emene': (6.4800, 7.5300),
        'Agbani': (6.4200, 7.4600),
        'Nike': (6.4900, 7.5400),
        'Achara Layout': (6.4380, 7.4980),
        'Trans-Ekulu': (6.4680, 7.4750),
        'Ugwuaji': (6.4100, 7.4700)
    }
    conn = get_db()
    user = conn.execute("SELECT location FROM users WHERE id = ?", (user_id,)).fetchone()
    conn.close()
    if user:
        loc_name = user['location'].split(',')[0].strip()
        return loc_map.get(loc_name, (6.4542, 7.4940))
    return (6.4542, 7.4940)

def create_trade(producer_name, consumer_name, watt_hours, price_per_kwh, pricing_rule, energy_mode='direct_solar'):
    if not pricing_rule or price_per_kwh is None:
        raise ValueError('A configured local pricing rule is required before a trade can be created.')
    kwh = round(float(watt_hours) / 1000.0, 4)
    total_price = round(kwh * float(price_per_kwh), 2)
    trade_id = f'OGP_{datetime.now().strftime("%Y%m%d%H%M%S")}_{uuid.uuid4().hex[:6].upper()}'
    created_at = datetime.now().isoformat()
    conn = get_db()
    try:
        conn.execute('''
            INSERT INTO trades
                (id, producer, consumer, watt_hours, kwh, price_per_kwh, total_price, status, created_at,
                 blockchain_tx, sms_sent, pricing_rule_id, disco_reference_rate, base_customer_rate,
                 service_fee_per_kwh, storage_premium_per_kwh, producer_share_pct, platform_share_pct,
                 other_fee_pct, energy_mode)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ''', (
            trade_id, producer_name, consumer_name, watt_hours, kwh, round(float(price_per_kwh), 2), total_price,
            'pending', created_at, None, 0, pricing_rule['id'], pricing_rule.get('disco_reference_rate'),
            pricing_rule.get('customer_rate_per_kwh'), pricing_rule.get('service_fee_per_kwh'),
            pricing_rule.get('storage_premium_per_kwh') if energy_mode == 'battery_backed' else None,
            pricing_rule.get('producer_share_pct'), pricing_rule.get('platform_share_pct'),
            pricing_rule.get('other_fee_pct'), energy_mode
        ))
        conn.commit()
    finally:
        conn.close()
    return {
        'id': trade_id, 'producer': producer_name, 'consumer': consumer_name, 'watt_hours': watt_hours,
        'kwh': kwh, 'price_per_kwh': round(float(price_per_kwh), 2), 'total_price': total_price,
        'status': 'pending', 'created_at': created_at, 'blockchain_tx': None, 'sms_sent': 0,
        'pricing_rule_id': pricing_rule['id'], 'energy_mode': energy_mode
    }
def simulate_sms(phone, message):
    print(f'[SMS] To: {phone} | Message: {message}')
    return True

def simulate_blockchain(trade_id, amount):
    tx_hash = f'0x{random.randint(10**15, 10**16-1):016x}'
    block = random.randint(100000, 200000)
    conn = get_db()
    conn.execute('''
        INSERT INTO blockchain (trade_id, tx_hash, block, amount, timestamp, status)
        VALUES (?,?,?,?,?,?)
    ''', (trade_id, tx_hash, block, amount, datetime.now().isoformat(), 'confirmed'))
    conn.commit()
    conn.close()
    return tx_hash, block

# ==============================
# Routes
# ==============================

@app.route('/')
def landing():
    if current_user.is_authenticated:
        if current_user.role == 'admin':
            return redirect(url_for('admin_dashboard'))
        elif current_user.role == 'producer':
            return redirect(url_for('producer_dashboard'))
        elif current_user.role == 'consumer':
            return redirect(url_for('consumer_dashboard'))
    return render_template(
        'landing.html',
        maps_api_key=GOOGLE_MAPS_API_KEY,
        maps_map_id=GOOGLE_MAPS_MAP_ID,
        node_ai_enabled=bool(OPENAI_API_KEY),
    )

@app.route('/login', methods=['GET', 'POST'])
def login():
    if current_user.is_authenticated:
        return redirect(url_for('landing'))
    if request.method == 'POST':
        email = request.form['email']
        password = request.form['password']
        conn = get_db()
        user = conn.execute("SELECT * FROM accounts WHERE email = ?", (email,)).fetchone()
        conn.close()
        if user and bcrypt.checkpw(password.encode('utf-8'), user['password_hash']):
            login_user(User(user['id'], user['user_id'], user['email'], user['role']))
            return redirect(url_for('landing'))
        return render_template('login.html', error='Invalid credentials')
    return render_template('login.html')

@app.route('/register', methods=['GET', 'POST'])
def register():
    if current_user.is_authenticated:
        return redirect(url_for('landing'))
    initial_role = str(request.args.get('role', 'producer')).strip().lower()
    if initial_role not in ('producer', 'consumer'):
        initial_role = 'producer'
    initial_tier = str(request.args.get('tier', 'unassigned')).strip().lower()
    if initial_tier not in ('gold', 'silver'):
        initial_tier = 'unassigned'
    template_config = {
        "maps_api_key": GOOGLE_MAPS_API_KEY,
        "maps_map_id": GOOGLE_MAPS_MAP_ID,
        "initial_role": initial_role,
        "initial_tier": initial_tier,
    }
    if request.method == 'POST':
        name = str(request.form.get('name', '')).strip()[:90]
        email = str(request.form.get('email', '')).strip().lower()[:160]
        password = request.form.get('password', '')
        role = str(request.form.get('role', '')).strip().lower()
        location_label = str(request.form.get('location_label', '')).strip()[:120]
        consent = request.form.get('location_share') == '1'
        raw_lat = str(request.form.get('location_lat', '')).strip()
        raw_lng = str(request.form.get('location_lng', '')).strip()
        phone = str(request.form.get('phone', '')).strip()[:25]
        capacity = str(request.form.get('capacity', '')).strip()[:40] if role == 'producer' else ''
        excess = str(request.form.get('excess', '')).strip()[:40] if role == 'producer' else ''
        business = str(request.form.get('business', '')).strip()[:80] if role == 'consumer' else ''
        consumer_need = str(request.form.get('consumer_need', '')).strip()[:120] if role == 'consumer' else ''
        if consumer_need:
            business = (business + ' · ' + consumer_need).strip(' ·')[:160]
        participant_tier = str(request.form.get('participant_tier', 'unassigned')).strip().lower() if role == 'producer' else 'bronze'
        if participant_tier not in ('gold', 'silver', 'unassigned'):
            participant_tier = 'unassigned'
        error = None
        if not name or not email or not password or not location_label:
            error = 'Complete your name, email, password and neighbourhood.'
        elif role not in ('producer', 'consumer'):
            error = 'Choose either solar producer or consumer.'
        elif len(password) < 8:
            error = 'Use a password with at least 8 characters.'
        elif not consent:
            error = 'Please approve the location-use consent to join the local network.'
        lat = lng = None
        if not error and (raw_lat or raw_lng):
            try:
                lat, lng = float(raw_lat), float(raw_lng)
                if not (math.isfinite(lat) and math.isfinite(lng) and -90 <= lat <= 90 and -180 <= lng <= 180):
                    raise ValueError('Coordinates are outside valid bounds.')
            except (TypeError, ValueError):
                error = 'The selected map location is invalid. Please choose your location again.'
                lat = lng = None
        elif not error and bool(GOOGLE_MAPS_API_KEY):
            error = 'Drop your location pin on the map or use your current location before registering.'
        if error:
            return render_template('register.html', error=error, **template_config)
        conn = get_db()
        try:
            exists = conn.execute('SELECT 1 FROM accounts WHERE email = ?', (email,)).fetchone()
            if exists:
                return render_template('register.html', error='An account with this email already exists. Sign in instead.', **template_config), 409
            user_id = f"{email.split('@')[0][:42]}_{uuid.uuid4().hex[:8]}"
            hashed = bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt())
            conn.execute('''
                INSERT INTO users
                    (id, name, type, location, capacity, excess, phone, business,
                     location_lat, location_lng, location_label, location_share, participant_tier)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
            ''', (user_id, name, role, location_label, capacity, excess, phone, business, lat, lng, location_label, participant_tier))
            conn.execute('INSERT INTO accounts (user_id, email, password_hash, role) VALUES (?, ?, ?, ?)', (user_id, email, hashed, role))
            conn.commit()
        except Exception:
            conn.rollback()
            app.logger.exception('OffGridPro registration failed')
            return render_template('register.html', error='We could not complete registration. Please try again.', **template_config), 500
        finally:
            conn.close()
        return redirect(url_for('login'))
    return render_template('register.html', **template_config)


@app.route('/logout')
@login_required
def logout():
    logout_user()
    return redirect(url_for('landing'))


# ---------- OffGridPro pricing rules and comparison ----------
def _ogp_admin_required():
    return current_user.is_authenticated and current_user.role == "admin"


def _ogp_rule_is_current(rule, now=None):
    now = now or datetime.now()
    today = now.date().isoformat()
    start_date = rule.get("effective_from")
    end_date = rule.get("effective_until")
    if start_date and today < start_date:
        return False
    if end_date and today > end_date:
        return False
    if rule.get("pricing_mode") == "time_window":
        start_time = rule.get("time_window_start")
        end_time = rule.get("time_window_end")
        if not start_time or not end_time:
            return False
        current = now.strftime("%H:%M")
        if start_time <= end_time:
            if not (start_time <= current <= end_time):
                return False
        elif not (current >= start_time or current <= end_time):
            return False
    return True


def _ogp_user_tier(user, role):
    try:
        value = (user["participant_tier"] or "").strip().lower()
    except Exception:
        value = ""
    if value:
        return value
    return "bronze" if role == "consumer" else "unassigned"


def _ogp_cluster_key(user):
    try:
        label = (user["location_label"] or user["location"] or "").strip()
    except Exception:
        label = ""
    return label


def _ogp_same_local_area(producer, consumer):
    p_label = _ogp_cluster_key(producer).casefold()
    c_label = _ogp_cluster_key(consumer).casefold()
    if p_label and c_label and p_label == c_label:
        return True
    try:
        p_lat, p_lng = float(producer["location_lat"]), float(producer["location_lng"])
        c_lat, c_lng = float(consumer["location_lat"]), float(consumer["location_lng"])
        return round(p_lat, 2) == round(c_lat, 2) and round(p_lng, 2) == round(c_lng, 2)
    except (TypeError, ValueError, KeyError, IndexError):
        return False


def get_pricing_rule_for_match(producer, consumer, energy_mode="direct_solar"):
    """Find the active approved rule for this exact local pair and energy mode."""
    if not producer or not consumer or not _ogp_same_local_area(producer, consumer):
        return None
    cluster = _ogp_cluster_key(consumer)
    producer_tier = _ogp_user_tier(producer, "producer")
    consumer_tier = _ogp_user_tier(consumer, "consumer")
    conn = get_db()
    try:
        rows = conn.execute(
            "SELECT * FROM pricing_rules WHERE active=1 AND (cluster_key='*' OR lower(cluster_key)=lower(?))",
            (cluster,)
        ).fetchall()
    finally:
        conn.close()
    candidates = []
    for row in rows:
        rule = dict(row)
        if rule.get("producer_tier") not in ("all", producer_tier):
            continue
        if rule.get("consumer_tier") not in ("all", consumer_tier):
            continue
        if rule.get("energy_mode") not in ("any", energy_mode):
            continue
        if not _ogp_rule_is_current(rule):
            continue
        if rule.get("customer_rate_per_kwh") is None:
            continue
        if energy_mode == "battery_backed" and rule.get("storage_premium_per_kwh") is None:
            continue
        shares = [rule.get("producer_share_pct"), rule.get("platform_share_pct"), rule.get("other_fee_pct")]
        if any(value is None for value in shares):
            continue
        if abs(sum(float(value) for value in shares) - 100.0) > 0.01:
            continue
        specificity = (
            0 if rule.get("cluster_key") == cluster else 1,
            0 if rule.get("producer_tier") == producer_tier else 1,
            0 if rule.get("consumer_tier") == consumer_tier else 1,
            0 if rule.get("energy_mode") == energy_mode else 1,
            rule.get("updated_at") or ""
        )
        candidates.append((specificity, rule))
    if not candidates:
        return None
    # Prefer the most specific profile; when two profiles have equal specificity,
    # use the latest admin update rather than silently selecting the oldest one.
    candidates.sort(key=lambda item: item[0][4], reverse=True)
    candidates.sort(key=lambda item: item[0][:4])
    return candidates[0][1]


def get_pricing_for_user(user, role):
    """Return one unambiguous local profile or a variable-rate summary for the dashboard."""
    if not user:
        return None
    cluster = _ogp_cluster_key(user)
    tier = _ogp_user_tier(user, role)
    tier_column = "consumer_tier" if role == "consumer" else "producer_tier"
    conn = get_db()
    try:
        rows = conn.execute(
            f"SELECT * FROM pricing_rules WHERE active=1 AND (cluster_key='*' OR lower(cluster_key)=lower(?)) AND ({tier_column}='all' OR {tier_column}=?) ORDER BY updated_at DESC",
            (cluster, tier)
        ).fetchall()
    finally:
        conn.close()
    current = [dict(row) for row in rows if _ogp_rule_is_current(dict(row))]
    if not current:
        return None
    values = set((r.get("disco_reference_rate"), r.get("customer_rate_per_kwh"), r.get("producer_share_pct"), r.get("platform_share_pct"), r.get("other_fee_pct"), r.get("energy_mode"), r.get("pricing_mode"), r.get("time_window_start"), r.get("time_window_end")) for r in current)
    if len(values) > 1:
        return {
            "id": None, "variable": True, "profiles_count": len(current),
            "cluster_key": cluster or "Local cluster", "tier_code": tier
        }
    profile = current[0]
    profile["variable"] = False
    if profile.get("customer_rate_per_kwh") is not None:
        effective_rate = float(profile["customer_rate_per_kwh"]) + float(profile.get("service_fee_per_kwh") or 0)
        if profile.get("energy_mode") == "battery_backed":
            effective_rate += float(profile.get("storage_premium_per_kwh") or 0)
        profile["effective_customer_rate_per_kwh"] = round(effective_rate, 2)
    else:
        profile["effective_customer_rate_per_kwh"] = None
    if profile.get("disco_reference_rate") is not None and profile.get("effective_customer_rate_per_kwh") is not None:
        profile["saving_per_kwh"] = round(float(profile["disco_reference_rate"]) - float(profile["effective_customer_rate_per_kwh"]), 2)
    else:
        profile["saving_per_kwh"] = None
    if profile.get("effective_customer_rate_per_kwh") is not None and profile.get("producer_share_pct") is not None:
        profile["producer_value_per_kwh"] = round(float(profile["effective_customer_rate_per_kwh"]) * float(profile["producer_share_pct"]) / 100.0, 2)
    else:
        profile["producer_value_per_kwh"] = None
    return profile


@app.route("/admin/pricing")
@login_required
def admin_pricing():
    if not _ogp_admin_required():
        return "Access denied", 403
    return render_template("admin_pricing.html")


@app.route("/api/admin/pricing-rules", methods=["GET", "POST"])
@login_required
def admin_pricing_rules():
    if not _ogp_admin_required():
        return jsonify({"error": "Access denied"}), 403
    conn = get_db()
    if request.method == "GET":
        try:
            rows = conn.execute("SELECT * FROM pricing_rules ORDER BY active DESC, updated_at DESC, id DESC").fetchall()
            return jsonify({"rules": [dict(row) for row in rows]})
        finally:
            conn.close()

    data = request.get_json(silent=True) or {}
    try:
        def number(name, maximum=100000.0):
            raw = data.get(name)
            if raw is None or raw == "":
                return None
            value = float(raw)
            if not math.isfinite(value) or value < 0 or value > maximum:
                raise ValueError(f"{name} must be between 0 and {maximum}.")
            return value
        rule_id = data.get("id")
        rule_name = str(data.get("rule_name") or "").strip()[:100]
        cluster_key = str(data.get("cluster_key") or "*").strip()[:120] or "*"
        producer_tier = str(data.get("producer_tier") or "all").strip().lower()
        consumer_tier = str(data.get("consumer_tier") or "all").strip().lower()
        energy_mode = str(data.get("energy_mode") or "direct_solar").strip().lower()
        pricing_mode = str(data.get("pricing_mode") or "cluster").strip().lower()
        if not rule_name:
            raise ValueError("Enter a name for this pricing profile.")
        if producer_tier not in ("all", "gold", "silver") or consumer_tier not in ("all", "bronze"):
            raise ValueError("Choose a supported producer and consumer tier.")
        if energy_mode not in ("direct_solar", "battery_backed", "any"):
            raise ValueError("Choose a supported energy mode.")
        if pricing_mode not in ("cluster", "time_window", "negotiated"):
            raise ValueError("Choose a supported pricing condition.")
        disco_rate = number("disco_reference_rate")
        customer_rate = number("customer_rate_per_kwh")
        producer_share = number("producer_share_pct", 100)
        platform_share = number("platform_share_pct", 100)
        other_fee = number("other_fee_pct", 100)
        service_fee = number("service_fee_per_kwh")
        storage_premium = number("storage_premium_per_kwh")
        if all(value is not None for value in (producer_share, platform_share, other_fee)) and abs(producer_share + platform_share + other_fee - 100.0) > 0.01:
            raise ValueError("Producer, OffGridPro and other fee shares must total 100%.")
        start_time = str(data.get("time_window_start") or "").strip() or None
        end_time = str(data.get("time_window_end") or "").strip() or None
        for value in (start_time, end_time):
            if value and not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", value):
                raise ValueError("Time windows must use HH:MM.")
        if pricing_mode == "time_window" and not (start_time and end_time):
            raise ValueError("Set both ends of the time window for a time-window rule.")
        effective_from = str(data.get("effective_from") or "").strip() or None
        effective_until = str(data.get("effective_until") or "").strip() or None
        for value in (effective_from, effective_until):
            if value and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
                raise ValueError("Effective dates must use YYYY-MM-DD.")
        fields = (
            rule_name, cluster_key, producer_tier, consumer_tier, energy_mode, pricing_mode,
            str(data.get("disco_name") or "").strip()[:100] or None,
            str(data.get("disco_band") or "").strip()[:24] or None,
            disco_rate, customer_rate, producer_share, platform_share, other_fee,
            service_fee, storage_premium, start_time, end_time, effective_from, effective_until,
            1 if data.get("active") else 0, datetime.now().isoformat(timespec="seconds")
        )
        if rule_id:
            conn.execute("""
                UPDATE pricing_rules SET rule_name=?, cluster_key=?, producer_tier=?, consumer_tier=?, energy_mode=?, pricing_mode=?,
                    disco_name=?, disco_band=?, disco_reference_rate=?, customer_rate_per_kwh=?, producer_share_pct=?, platform_share_pct=?,
                    other_fee_pct=?, service_fee_per_kwh=?, storage_premium_per_kwh=?, time_window_start=?, time_window_end=?,
                    effective_from=?, effective_until=?, active=?, updated_at=? WHERE id=?
            """, fields + (int(rule_id),))
            if conn.total_changes == 0:
                raise ValueError("Pricing profile was not found.")
        else:
            conn.execute("""
                INSERT INTO pricing_rules (rule_name, cluster_key, producer_tier, consumer_tier, energy_mode, pricing_mode,
                    disco_name, disco_band, disco_reference_rate, customer_rate_per_kwh, producer_share_pct, platform_share_pct,
                    other_fee_pct, service_fee_per_kwh, storage_premium_per_kwh, time_window_start, time_window_end,
                    effective_from, effective_until, active, updated_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """, fields)
        conn.commit()
        return jsonify({"success": True})
    except (TypeError, ValueError, sqlite3.Error) as exc:
        conn.rollback()
        return jsonify({"error": str(exc) or "Invalid pricing profile."}), 400
    finally:
        conn.close()


@app.route("/api/admin/pricing-rules/<int:rule_id>", methods=["DELETE"])
@login_required
def delete_admin_pricing_rule(rule_id):
    if not _ogp_admin_required():
        return jsonify({"error": "Access denied"}), 403
    conn = get_db()
    try:
        cursor = conn.execute("DELETE FROM pricing_rules WHERE id=?", (rule_id,))
        conn.commit()
        if cursor.rowcount == 0:
            return jsonify({"error": "Pricing profile not found."}), 404
        return jsonify({"success": True})
    finally:
        conn.close()


@app.route("/api/pricing/current")
@login_required
def current_user_pricing():
    conn = get_db()
    try:
        user = conn.execute("SELECT * FROM users WHERE id=?", (current_user.user_id,)).fetchone()
    finally:
        conn.close()
    pricing = get_pricing_for_user(user, current_user.role)
    return jsonify({"pricing": pricing, "participant_tier": _ogp_user_tier(user, current_user.role) if user else None})



# ---------- Admin Dashboard ----------
@app.route('/admin')
@login_required
def admin_dashboard():
    if current_user.role != 'admin':
        return "Access denied", 403
    return render_template('admin.html')

# ---------- Producer Dashboard ----------
@app.route('/producer')
@login_required
def producer_dashboard():
    if current_user.role != 'producer':
        return "Access denied", 403
    conn = get_db()
    user = conn.execute("SELECT * FROM users WHERE id = ?", (current_user.user_id,)).fetchone()
    trades = conn.execute("SELECT * FROM trades WHERE producer = ? ORDER BY created_at DESC", (user['name'],)).fetchall()
    total_earnings = conn.execute("SELECT SUM(COALESCE(producer_payout,total_price)) FROM trades WHERE producer = ? AND status='completed'", (user['name'],)).fetchone()[0] or 0
    today = datetime.now().date().isoformat()
    today_earnings = conn.execute("SELECT SUM(COALESCE(producer_payout,total_price)) FROM trades WHERE producer = ? AND status='completed' AND substr(created_at,1,10)=?", (user['name'], today)).fetchone()[0] or 0
    pricing = get_pricing_for_user(user, 'producer')
    conn.close()
    return render_template('producer.html', user=user, trades=trades, total_earnings=total_earnings, today_earnings=today_earnings, pricing=pricing)

# ---------- Consumer Dashboard ----------
@app.route('/consumer')
@login_required
def consumer_dashboard():
    if current_user.role != 'consumer':
        return "Access denied", 403
    conn = get_db()
    user = conn.execute("SELECT * FROM users WHERE id = ?", (current_user.user_id,)).fetchone()
    trades = conn.execute("SELECT * FROM trades WHERE consumer = ? ORDER BY created_at DESC", (user['name'],)).fetchall()
    total_spent = conn.execute("SELECT SUM(total_price) FROM trades WHERE consumer = ? AND status='completed'", (user['name'],)).fetchone()[0] or 0
    today = datetime.now().date().isoformat()
    today_spent = conn.execute("SELECT SUM(total_price) FROM trades WHERE consumer = ? AND status='completed' AND substr(created_at,1,10)=?", (user['name'], today)).fetchone()[0] or 0
    pricing = get_pricing_for_user(user, 'consumer')
    conn.close()
    return render_template('consumer.html', user=user, trades=trades, total_spent=total_spent, today_spent=today_spent, pricing=pricing)

# ==============================
# API Routes
# ==============================

@app.route('/api/users')
@login_required
def get_users():
    conn = get_db()
    try:
        if current_user.role == 'admin':
            rows = conn.execute("SELECT id, name, type, location, capacity, excess, business FROM users ORDER BY location, type, name LIMIT 500").fetchall()
            users = []
            for row in rows:
                lat, lng = get_user_location(row['id'])
                users.append({
                    'id': row['id'], 'name': row['name'], 'type': row['type'], 'location': row['location'],
                    'lat': round(float(lat), 2), 'lng': round(float(lng), 2),
                    'details': {'capacity': row['capacity'], 'excess': row['excess'], 'business': row['business']}
                })
            return jsonify(users)

        current = conn.execute("SELECT * FROM users WHERE id=?", (current_user.user_id,)).fetchone()
        if not current:
            return jsonify([])
        counterpart_type = 'producer' if current_user.role == 'consumer' else 'consumer'
        rows = conn.execute(
            "SELECT * FROM users WHERE type=? AND COALESCE(location_share,0)=1 ORDER BY name LIMIT 300",
            (counterpart_type,)
        ).fetchall()
        users = []
        for row in rows:
            if not _ogp_same_local_area(row, current):
                continue
            users.append({
                'id': row['id'], 'name': row['name'], 'type': row['type'], 'location': row['location'],
                'details': {'capacity': row['capacity'], 'excess': row['excess'], 'business': row['business']}
            })
        return jsonify(users)
    finally:
        conn.close()


@app.route('/api/trades', methods=['GET'])
@login_required
def get_trades():
    conn = get_db()
    pending = conn.execute("SELECT * FROM trades WHERE status='pending' ORDER BY created_at DESC").fetchall()
    completed = conn.execute("SELECT * FROM trades WHERE status IN ('completed','failed') ORDER BY created_at DESC").fetchall()
    blockchain = conn.execute("SELECT * FROM blockchain ORDER BY timestamp DESC").fetchall()
    conn.close()
    all_trades = list(pending) + list(completed)
    stats = {
        'total_trades': len(all_trades),
        'completed_trades': len([t for t in completed if t['status'] == 'completed']),
        'pending_trades': len(pending),
        'total_revenue': sum([t['total_price'] for t in completed if t['status'] == 'completed'])
    }
    return jsonify({
        'pending': [dict(row) for row in pending],
        'completed': [dict(row) for row in completed],
        'stats': stats,
        'blockchain': [dict(row) for row in blockchain]
    })

@app.route('/api/pricing/quote', methods=['POST'])
@login_required
def quote_local_pricing():
    if current_user.role != 'consumer':
        return jsonify({'error': 'Only a consumer account can request a local purchase quote.'}), 403
    data = request.get_json(silent=True) or {}
    producer_id = str(data.get('producer_id') or '').strip()
    energy_mode = str(data.get('energy_mode') or 'direct_solar').strip().lower()
    try:
        watt_hours = float(data.get('watt_hours', 0))
    except (TypeError, ValueError):
        return jsonify({'error': 'Enter a valid energy amount.'}), 400
    if not math.isfinite(watt_hours) or watt_hours < 500:
        return jsonify({'error': 'Enter at least 500 watt-hours.'}), 400
    if energy_mode not in ('direct_solar', 'battery_backed'):
        return jsonify({'error': 'Choose a supported energy mode.'}), 400
    conn = get_db()
    try:
        producer = conn.execute("SELECT * FROM users WHERE id=? AND type='producer' AND COALESCE(location_share,0)=1", (producer_id,)).fetchone()
        consumer = conn.execute("SELECT * FROM users WHERE id=? AND type='consumer'", (current_user.user_id,)).fetchone()
    finally:
        conn.close()
    if not producer or not consumer:
        return jsonify({'error': 'This producer is not available for a local matched offer.'}), 404
    rule = get_pricing_rule_for_match(producer, consumer, energy_mode)
    if not rule:
        return jsonify({'error': 'No active pricing profile matches this producer, consumer tier, cluster and energy mode.'}), 409
    base_rate = float(rule['customer_rate_per_kwh'])
    service_fee = float(rule.get('service_fee_per_kwh') or 0)
    storage_premium = float(rule.get('storage_premium_per_kwh') or 0) if energy_mode == 'battery_backed' else 0
    rate = round(base_rate + service_fee + storage_premium, 2)
    if rate <= 0:
        return jsonify({'error': 'The matched local pricing profile does not contain a positive customer rate.'}), 409
    kwh = round(watt_hours / 1000.0, 4)
    disco_rate = rule.get('disco_reference_rate')
    saving = round(float(disco_rate) - rate, 2) if disco_rate is not None else None
    return jsonify({
        'pricing_rule_id': rule['id'], 'rule_name': rule['rule_name'], 'cluster_key': rule.get('cluster_key'),
        'energy_mode': energy_mode, 'kwh': kwh, 'base_rate_per_kwh': round(base_rate, 2),
        'service_fee_per_kwh': round(service_fee, 2), 'storage_premium_per_kwh': round(storage_premium, 2),
        'customer_rate_per_kwh': rate, 'estimated_total': round(kwh * rate, 2),
        'disco_name': rule.get('disco_name'), 'disco_band': rule.get('disco_band'),
        'disco_reference_rate': disco_rate, 'difference_per_kwh': saving,
        'comparison_label': 'below' if saving is not None and saving >= 0 else ('above' if saving is not None else 'not configured')
    })

@app.route('/api/trades', methods=['POST'])
@login_required
def new_trade():
    data = request.get_json(silent=True) or {}
    try:
        watt_hours = float(data.get('watt_hours', 0))
    except (TypeError, ValueError):
        return jsonify({'error': 'Enter a valid energy amount.'}), 400
    if not math.isfinite(watt_hours) or watt_hours <= 0:
        return jsonify({'error': 'Enter a valid energy amount.'}), 400
    energy_mode = str(data.get('energy_mode', 'direct_solar')).strip().lower()
    if energy_mode not in ('direct_solar', 'battery_backed'):
        return jsonify({'error': 'Choose a supported energy mode.'}), 400

    conn = get_db()
    try:
        if current_user.role == 'admin':
            producer_id = str(data.get('producer_id') or '').strip()
            consumer_id = str(data.get('consumer_id') or '').strip()
            if not producer_id and data.get('producer'):
                row = conn.execute("SELECT id FROM users WHERE name=? AND type='producer' LIMIT 1", (str(data.get('producer')),)).fetchone()
                producer_id = row['id'] if row else ''
            if not consumer_id and data.get('consumer'):
                row = conn.execute("SELECT id FROM users WHERE name=? AND type='consumer' LIMIT 1", (str(data.get('consumer')),)).fetchone()
                consumer_id = row['id'] if row else ''
        elif current_user.role == 'consumer':
            producer_id = str(data.get('producer_id') or '').strip()
            consumer_id = current_user.user_id
        else:
            return jsonify({'error': 'Only a consumer or administrator can initiate a purchase.'}), 403
        producer = conn.execute("SELECT * FROM users WHERE id=? AND type='producer'", (producer_id,)).fetchone()
        consumer = conn.execute("SELECT * FROM users WHERE id=? AND type='consumer'", (consumer_id,)).fetchone()
    finally:
        conn.close()
    if not producer or not consumer:
        return jsonify({'error': 'Select a valid local producer and consumer.'}), 400
    rule = get_pricing_rule_for_match(producer, consumer, energy_mode)
    if not rule:
        return jsonify({'error': 'There is no active pricing rule for this producer, consumer tier, cluster and energy mode yet.'}), 409
    requested_rule_id = data.get('pricing_rule_id')
    if requested_rule_id not in (None, '') and str(requested_rule_id) != str(rule['id']):
        return jsonify({'error': 'The local offer changed after your quote. Review the updated price before submitting.'}), 409
    base_rate = float(rule['customer_rate_per_kwh'])
    service_fee = float(rule.get('service_fee_per_kwh') or 0)
    storage_premium = float(rule.get('storage_premium_per_kwh') or 0) if energy_mode == 'battery_backed' else 0
    total_rate = round(base_rate + service_fee + storage_premium, 2)
    if total_rate <= 0:
        return jsonify({'error': 'The matched pricing profile does not contain a valid customer rate.'}), 409
    try:
        trade = create_trade(producer['name'], consumer['name'], watt_hours, total_rate, rule, energy_mode)
    except (ValueError, sqlite3.Error) as exc:
        app.logger.warning('OffGridPro trade creation failed: %s', type(exc).__name__)
        return jsonify({'error': 'The matched trade could not be created. Please try again.'}), 500
    socketio.emit('new_trade', trade)
    return jsonify(trade)


@app.route('/api/trades/<trade_id>/validate', methods=['POST'])
@login_required
def validate_trade(trade_id):
    conn = get_db()
    trade = conn.execute("SELECT * FROM trades WHERE id = ? AND status='pending'", (trade_id,)).fetchone()
    if not trade:
        conn.close()
        return jsonify({'error': 'Trade not found or already processed'}), 404
    if current_user.role not in ('admin', 'producer'):
        conn.close()
        return jsonify({'error': 'Only the matching producer or administrator can process this request.'}), 403
    if current_user.role == 'producer':
        owner = conn.execute("SELECT name FROM users WHERE id=?", (current_user.user_id,)).fetchone()
        if not owner or owner['name'] != trade['producer']:
            conn.close()
            return jsonify({'error': 'This trade does not belong to your producer account.'}), 403
    shares = [trade['producer_share_pct'], trade['platform_share_pct'], trade['other_fee_pct']]
    if any(value is None for value in shares) or abs(sum(float(value) for value in shares) - 100.0) > 0.01:
        conn.close()
        return jsonify({'error': 'This trade has no valid pricing split snapshot and cannot be processed.'}), 409

    # This remains a workflow simulation until verified node telemetry and payment settlement are connected.
    delivered = random.random() < 0.75
    if delivered:
        total = float(trade['total_price'] or 0)
        producer_payout = round(total * float(trade['producer_share_pct']) / 100.0, 2)
        platform_fee = round(total * float(trade['platform_share_pct']) / 100.0, 2)
        other_fee = round(total * float(trade['other_fee_pct']) / 100.0, 2)
        conn.execute("UPDATE trades SET status='completed', producer_payout=?, platform_fee=?, other_fee=? WHERE id=?",
                     (producer_payout, platform_fee, other_fee, trade_id))
        conn.commit()
        tx_hash, block = simulate_blockchain(trade_id, total)
        conn.execute("UPDATE trades SET blockchain_tx=? WHERE id=?", (tx_hash, trade_id))
        conn.commit()
        conn.close()
        return jsonify({
            'status': 'completed', 'producer_payout': producer_payout, 'platform_fee': platform_fee,
            'other_fee': other_fee, 'total_price': total, 'tx_hash': tx_hash, 'block': block,
            'demo_simulation': True
        })

    conn.execute("UPDATE trades SET status='failed' WHERE id=?", (trade_id,))
    conn.commit()
    conn.close()
    return jsonify({'status': 'failed', 'demo_simulation': True})


@app.route('/api/trades/<trade_id>/reject', methods=['POST'])
@login_required
def reject_trade(trade_id):
    conn = get_db()
    try:
        trade = conn.execute("SELECT * FROM trades WHERE id=? AND status='pending'", (trade_id,)).fetchone()
        if not trade:
            return jsonify({'error': 'Trade not found or already processed.'}), 404
        if current_user.role == 'producer':
            owner = conn.execute("SELECT name FROM users WHERE id=?", (current_user.user_id,)).fetchone()
            if not owner or owner['name'] != trade['producer']:
                return jsonify({'error': 'This request does not belong to your producer account.'}), 403
        elif current_user.role != 'admin':
            return jsonify({'error': 'Only the matching producer or administrator can reject this request.'}), 403
        conn.execute("UPDATE trades SET status='failed' WHERE id=?", (trade_id,))
        conn.commit()
        return jsonify({'status': 'rejected', 'payment_collected': False, 'note': 'No payment was collected by this workflow.'})
    finally:
        conn.close()


@app.route('/api/stats')
@login_required
def get_stats():
    conn = get_db()
    completed = conn.execute("SELECT * FROM trades WHERE status='completed'").fetchall()
    conn.close()
    now = datetime.now()
    daily_revenue = []
    daily_energy = []
    for i in range(6, -1, -1):
        day = now - timedelta(days=i)
        day_str = day.strftime('%Y-%m-%d')
        day_trades = [t for t in completed if t['created_at'].startswith(day_str)]
        revenue = sum([t['total_price'] for t in day_trades]) if day_trades else random.randint(200, 3000)
        energy = sum([t['kwh'] for t in day_trades]) if day_trades else random.randint(2, 20)
        daily_revenue.append({'date': day_str, 'revenue': round(revenue, 2)})
        daily_energy.append({'date': day_str, 'kwh': round(energy, 1)})
    return jsonify({
        'daily_revenue': daily_revenue,
        'daily_energy': daily_energy,
        'total_revenue': sum([t['total_price'] for t in completed]),
        'total_energy': sum([t['kwh'] for t in completed])
    })

@app.route('/api/predictions')
@login_required
def get_predictions():
    conn = get_db()
    completed = conn.execute("SELECT * FROM trades WHERE status='completed'").fetchall()
    conn.close()
    if len(completed) < 3:
        predictions = []
        for i in range(1, 8):
            pred = {
                'date': (datetime.now() + timedelta(days=i)).strftime('%Y-%m-%d'),
                'predicted_revenue': round(random.uniform(1000, 5000), 2),
                'predicted_energy': round(random.uniform(10, 40), 1)
            }
            predictions.append(pred)
        return jsonify(predictions)
    avg_revenue = sum([t['total_price'] for t in completed]) / len(completed)
    avg_energy = sum([t['kwh'] for t in completed]) / len(completed)
    predictions = []
    for i in range(1, 8):
        pred = {
            'date': (datetime.now() + timedelta(days=i)).strftime('%Y-%m-%d'),
            'predicted_revenue': round(avg_revenue * (1 + random.uniform(-0.2, 0.2)), 2),
            'predicted_energy': round(avg_energy * (1 + random.uniform(-0.2, 0.2)), 1)
        }
        predictions.append(pred)
    return jsonify(predictions)

@app.route('/api/anomalies')
@login_required
def get_anomalies():
    conn = get_db()
    all_trades = conn.execute("SELECT * FROM trades").fetchall()
    conn.close()
    anomalies = []
    for trade in all_trades:
        if trade['kwh'] > 10:
            anomalies.append({
                'trade_id': trade['id'],
                'type': 'large_trade',
                'message': f'Unusually large trade: {trade["kwh"]}kWh',
                'severity': 'warning'
            })
        producer_failures = [t for t in all_trades if t['producer'] == trade['producer'] and t['status'] == 'failed']
        if len(producer_failures) > 2:
            anomalies.append({
                'trade_id': trade['id'],
                'type': 'producer_failures',
                'message': f'Producer {trade["producer"]} has {len(producer_failures)} failed trades',
                'severity': 'high'
            })
    return jsonify(anomalies[:10])

# ---------- AI Chat API ----------
@app.route('/api/chat', methods=['POST'])
@login_required
def chat():
    data = request.json
    message = data.get('message', '').lower()
    user_id = current_user.user_id

    conn = get_db()
    user = conn.execute("SELECT name, type FROM users WHERE id = ?", (user_id,)).fetchone()
    conn.close()
    if not user:
        return jsonify({'response': "❌ User not found."})

    if 'buy' in message and 'kwh' in message:
        match = re.search(r'buy\s+(\d+\.?\d*)\s*kwh\s+from\s+([\w\s]+)', message)
        if match:
            amount = float(match.group(1))
            producer_name = match.group(2).strip()
            conn = get_db()
            producer = conn.execute("SELECT name FROM users WHERE name LIKE ? AND type='producer'", (f'%{producer_name}%',)).fetchone()
            if producer:
                consumer_record = conn.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
                producer_record = conn.execute("SELECT * FROM users WHERE name=? AND type='producer' LIMIT 1", (producer['name'],)).fetchone()
                rule = get_pricing_rule_for_match(producer_record, consumer_record, 'direct_solar')
                if not rule:
                    conn.close()
                    return jsonify({"response": "I found that producer, but this local cluster needs an approved pricing profile before a purchase can be created."})
                total_rate = float(rule['customer_rate_per_kwh']) + float(rule.get('service_fee_per_kwh') or 0)
                trade = create_trade(producer['name'], user['name'], amount * 1000, total_rate, rule, 'direct_solar')
                conn.close()
                return jsonify({'response': f"✅ Trade created! You bought {amount} kWh from {producer['name']} for ₦{trade['total_price']}. Trade ID: {trade['id']}"})
            else:
                return jsonify({'response': "❌ Producer not found. Please check the name."})
        else:
            return jsonify({'response': "⚠️ Please say: 'buy [amount] kWh from [producer name]'"})

    elif 'balance' in message or 'spent' in message:
        conn = get_db()
        total = conn.execute("SELECT SUM(total_price) FROM trades WHERE consumer = ? AND status='completed'", (user['name'],)).fetchone()[0] or 0
        conn.close()
        return jsonify({'response': f"💰 Your total spending: ₦{total:.2f}"})

    elif 'history' in message or 'trades' in message:
        conn = get_db()
        trades = conn.execute("SELECT * FROM trades WHERE consumer = ? OR producer = ? ORDER BY created_at DESC LIMIT 5", (user['name'], user['name'])).fetchall()
        conn.close()
        if trades:
            lines = []
            for t in trades:
                lines.append(f"{t['created_at'][:10]} – {t['producer']} → {t['consumer']} ({t['kwh']} kWh, ₦{t['total_price']}) – {t['status']}")
            return jsonify({'response': "📋 Recent trades:\n" + "\n".join(lines)})
        else:
            return jsonify({'response': "📭 No trades yet."})

    elif 'help' in message:
        return jsonify({'response': "🤖 I can help you:\n- Buy power: 'buy 3 kWh from Mr. Ade'\n- Check balance: 'balance'\n- View history: 'history'\n- Get help: 'help'"})
    else:
        return jsonify({'response': "🤖 I'm your energy assistant. Try: 'buy 3 kWh from Mr. Ade' or 'help'."})

# ==============================
# Main
# ==============================
if __name__ == '__main__':
    init_db()
    socketio.run(app, debug=True, host='0.0.0.0', port=5000, allow_unsafe_werkzeug=True)
