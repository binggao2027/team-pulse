#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""team-pulse 构建器：把一份 team.config.json 渲染成可部署的静态应用。

用法：
    python scripts/init_workspace.py --config team.config.json --out dist

产物：
    dist/  —— 直接交给 WorkBuddy「发布为应用」或任意静态托管。

设计原则：
    1. 不联网也能构建（SDK / 二维码有本地兜底，联网时自动取最新版）。
    2. 所有品牌信息只来自 config，模板内零硬编码。
    3. 幂等：重复执行覆盖 dist，不影响源码模板。
"""

import argparse
import json
import os
import shutil
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(ROOT, 'app')
TPL = os.path.join(ROOT, 'templates')

# 两种布局自动兼容：
#   · 仓库布局：app/{index.html,...} + templates/presets/*.json
#   · 上传包扁平布局（WorkBuddy 只允许两级目录）：templates/{index.html,...} + templates/presets-*.json
FLAT = (not os.path.exists(os.path.join(APP, 'app.js'))) and os.path.exists(os.path.join(TPL, 'app.js'))
SDK_LOCAL = os.path.join(TPL, 'assets-wbcloud-sdk.js') if FLAT else os.path.join(APP, 'assets', 'wbcloud-sdk.js')
SDK_URL = 'https://cdn.jsdelivr.net/npm/@tencent-ai/workbuddy-cloud-sdk@dev/lib/index.global.js'
QR_URL = 'https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data='


def tpl_path(name):
    """取模板文件的实际路径（兼容仓库布局与扁平上传布局）。"""
    return os.path.join(TPL if FLAT else APP, name)


def preset_path(preset):
    if FLAT:
        return os.path.join(TPL, 'presets-%s.json' % preset)
    return os.path.join(ROOT, 'templates', 'presets', '%s.json' % preset)


def iter_assets():
    """遍历模板素材：仓库布局读 app/assets/*，扁平布局读 templates/assets-*。"""
    if FLAT:
        for fn in sorted(os.listdir(TPL)):
            if fn.startswith('assets-'):
                yield fn[len('assets-'):], os.path.join(TPL, fn)
        return
    d = os.path.join(APP, 'assets')
    if os.path.isdir(d):
        for fn in sorted(os.listdir(d)):
            yield fn, os.path.join(d, fn)

# 深海青视觉体系：旧橙色系 → 新办公色系。
# 只在构建时做一次文本替换，模板保持可读、可审阅。
THEME_MAP = {
    '#ff7a15': '#0E7490', '#e86300': '#0A5A70', '#ff8922': '#06B6D4',
    '#ff6200': '#0891B2', '#ffb877': '#67E8F9', '#ffb26b': '#67E8F9',
    '#ffc08a': '#CFFAFE', '#ffc48c': '#A5F3FC', '#ffd3a8': '#A5F3FC',
    '#ffd9b8': '#CFFAFE', '#fff0e2': '#ECFEFF', '#fff2e6': '#F0FDFA',
    '#fff9f3': '#F8FAFC', '#ff8a2b': '#22D3EE', '#ff6a12': '#F59E0B',
    '#ffdcc0': '#FDE68A', '#c2681a': '#155E75', '#c96a12': '#0E7490',
    '#b85a0c': '#164E63', '#b04f08': '#155E75', '#faf7f4': '#F8FAFC',
    '#ff9a4d': '#67E8F9', '#a89b90': '#94A3B8', '#1a1a18': '#0F172A',
    '#6b5a4b': '#475569', '#8a7c6e': '#64748B', '#a3968a': '#94A3B8',
    '#b3a396': '#94A3B8', '#8a6b4d': '#475569', '#e8cdb6': '#CBD5E1',
}

TEXT_FILES = ('index.html', 'styles.css', 'app.js', 'sw.js', 'manifest.webmanifest')


def apply_theme(text):
    """把模板里的旧暖色系统一迁移到深海青色系。

    · 显式映射处理品牌主色与「今日」琥珀高亮；
    · 其余暖色按色相迁移，保留原有明暗层次，避免界面失去立体感；
    · 红/绿/紫等语义色与中性灰不受影响。
    """
    import re
    import colorsys

    # 「今日进展」专用琥珀色，必须保留为暖色，形成唯一视觉锚点
    amber = {'#ff6a12': '#F59E0B', '#ffdcc0': '#FDE68A', '#ffb26b': '#FFB547',
             '#ffa24c': '#F59E0B', '#ffc188': '#FCD34D', '#a8770e': '#B45309'}

    def one(m):
        h = m.group(0).lower()
        if h in THEME_MAP:
            return THEME_MAP[h]
        if h in amber:
            return amber[h]
        r, g, b = int(h[1:3], 16) / 255, int(h[3:5], 16) / 255, int(h[5:7], 16) / 255
        hh, ll, ss = colorsys.rgb_to_hls(r, g, b)
        deg = hh * 360
        # 保留红/绿/蓝紫等语义色；只迁移橙棕黄区间
        if not (10 <= deg <= 65 and ss > 0.10):
            return m.group(0)
        # 深色压到深青，浅色压到浅青，饱和度略降以免刺眼
        target_h = 194 if ll > 0.30 else 192
        target_s = min(ss * 0.62, 0.72)
        target_l = min(max(ll * 0.96, 0.06), 0.96)
        rr, gg, bb = colorsys.hls_to_rgb(target_h / 360.0, target_l, target_s)
        return '#%02X%02X%02X' % (round(rr * 255), round(gg * 255), round(bb * 255))

    return re.sub(r'#[0-9a-fA-F]{6}', one, text)


def die(msg):
    print('[错误] ' + msg, file=sys.stderr)
    sys.exit(1)


def load_json(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def deep_merge(base, extra):
    out = dict(base)
    for k, v in extra.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def apply_preset(cfg):
    preset = cfg.get('preset')
    if not preset:
        return cfg
    path = preset_path(str(preset))
    if not os.path.exists(path):
        die('找不到场景预设：' + path)
    return deep_merge(load_json(path), cfg)


def validate(cfg):
    for key in ('brand', 'workspace'):
        if not isinstance(cfg.get(key), dict):
            die('配置缺少 "' + key + '" 对象')
    w = cfg['workspace']
    for key in ('publishableKey', 'shareCode', 'appUrl'):
        if not w.get(key) or str(w[key]).startswith('请替换'):
            die('workspace.' + key + ' 尚未填写')
    if not cfg['brand'].get('name'):
        die('brand.name 不能为空')
    if not cfg.get('members'):
        die('members 至少要有 1 个人')


def fetch(url, dest, timeout=15):
    """尽力下载；失败不阻断构建。"""
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'team-pulse-builder/1.0'})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            data = r.read()
        if not data or len(data) < 100:
            return False
        with open(dest, 'wb') as f:
            f.write(data)
        return True
    except Exception as e:
        print('  · 跳过在线获取（%s）' % type(e).__name__)
        return False


def render(cfg, out):
    ver = int(cfg.get('deployment', {}).get('version') or 1)
    b = cfg['brand']
    w = cfg['workspace']
    mapping = {
        '{{VER}}': str(ver),
        '{{BRAND_NAME}}': str(b.get('name') or '团队'),
        '{{APP_NAME}}': str(b.get('shortName') or b.get('appName') or '进展同步'),
        '{{SLOGAN}}': str(b.get('slogan') or ''),
        '{{SHARECODE}}': str(w.get('shareCode') or ''),
    }

    for name in TEXT_FILES:
        src = tpl_path(name)
        if not os.path.exists(src):
            die('模板缺失：' + src)
        with open(src, encoding='utf-8') as f:
            text = f.read()
        for k, v in mapping.items():
            text = text.replace(k, v)
        text = apply_theme(text)
        dst = os.path.join(out, name)
        with open(dst, 'w', encoding='utf-8') as f:
            f.write(text)

    # 可选换肤：替换主色系（默认值原样保留，避免无谓 diff）
    accent = b.get('accent')
    if accent and accent.lower() != '#0e7490':
        path = os.path.join(out, 'styles.css')
        with open(path, encoding='utf-8') as f:
            css = f.read()
        for a, c in (('#0E7490', accent), ('#0A5A70', b.get('accentDeep') or accent),
                     ('#06B6D4', b.get('accentBright') or accent)):
            css = css.replace(a, c).replace(a.lower(), str(c).lower())
        with open(path, 'w', encoding='utf-8') as f:
            f.write(css)

    # 运行时配置：app.js 从这里读取品牌、云连接与模块开关
    runtime = {
        'brand': {
            'name': b.get('name'),
            'shortName': b.get('shortName'),
            'appName': b.get('appName'),
            'slogan': b.get('slogan'),
        },
        'workspace': {
            'endpoint': w.get('endpoint'),
            'oauthRelayBaseUrl': w.get('oauthRelayBaseUrl'),
            'publishableKey': w.get('publishableKey'),
            'shareCode': w.get('shareCode'),
            'appUrl': w.get('appUrl'),
        },
        'members': cfg.get('members') or [],
        'modules': cfg.get('modules') or {},
        'reminder': {
            'enabled': (cfg.get('reminder') or {}).get('enabled', False),
            'time': (cfg.get('reminder') or {}).get('time', '17:00'),
            'workdaysOnly': (cfg.get('reminder') or {}).get('workdaysOnly', True),
        },
        'preset': cfg.get('preset') or 'custom',
    }
    with open(os.path.join(out, 'config.js'), 'w', encoding='utf-8') as f:
        f.write('/* 由 init_workspace.py 生成，请勿手改；改配置后重新构建 */\n')
        f.write('window.TEAM_CONFIG = ' + json.dumps(runtime, ensure_ascii=False, indent=2) + ';\n')

    # 静态素材
    assets_out = os.path.join(out, 'assets')
    os.makedirs(assets_out, exist_ok=True)
    import base64
    for fn, src in iter_assets():
        if fn == 'wbcloud-sdk.js' or fn == 'qr.png':
            continue
        if fn.endswith('.b64'):
            # 图标以文本形式入库，构建时还原为 PNG（仓库保持纯文本可审阅）
            with open(src, encoding='ascii') as f:
                raw = base64.b64decode(f.read().strip())
            with open(os.path.join(assets_out, fn[:-4]), 'wb') as f:
                f.write(raw)
        else:
            # SVG 等文本素材直接复制
            shutil.copy2(src, os.path.join(assets_out, fn))

    # 云 SDK：优先本地缓存，否则在线取；都不行则提示（app.js 仍有 CDN 兜底）
    sdk_dst = os.path.join(assets_out, 'wbcloud-sdk.js')
    if os.path.exists(SDK_LOCAL):
        shutil.copy2(SDK_LOCAL, sdk_dst)
        print('  · SDK：使用本地缓存')
    elif not fetch(SDK_URL, sdk_dst):
        print('  · SDK：未内置，运行时会依次尝试公共 CDN')

    # 入口二维码：构建时生成，运行时不依赖第三方
    qr_dst = os.path.join(assets_out, 'qr.png')
    if w.get('appUrl'):
        from urllib.parse import quote
        fetch(QR_URL + quote(str(w['appUrl']), safe=''), qr_dst, timeout=12)
    if not os.path.exists(qr_dst):
        print('  · 二维码：未生成，入口图会自动跳过二维码区域（不影响使用）')

    # 提醒脚本配置（脱敏后只写示例，真实 webhook 由使用者本地填写）
    remind = cfg.get('reminder') or {}
    if remind.get('enabled') and remind.get('channel') in ('wecom', 'feishu', 'dingtalk'):
        notify_cfg = {
            'team_name': b.get('name'),
            'channel': remind['channel'],
            'webhook': remind.get('webhook') or '',
            'endpoint': w.get('endpoint'),
            'publishable_key': w.get('publishableKey'),
            'app_url': w.get('appUrl'),
            'time': remind.get('time'),
            'workdays_only': remind.get('workdaysOnly', True),
            'name_to_mobile': remind.get('nameToMobile') or {},
            'exclude_names': remind.get('excludeNames') or [],
        }
        with open(os.path.join(out, 'notify.config.json'), 'w', encoding='utf-8') as f:
            json.dump(notify_cfg, f, ensure_ascii=False, indent=2)


def main():
    ap = argparse.ArgumentParser(description='渲染 team-pulse 静态应用')
    ap.add_argument('--config', default=os.path.join(ROOT, 'team.config.json'))
    ap.add_argument('--out', default=os.path.join(ROOT, 'dist'))
    args = ap.parse_args()

    cfg_path = os.path.abspath(args.config)
    if not os.path.exists(cfg_path):
        die('找不到配置文件：' + cfg_path)
    cfg = apply_preset(load_json(cfg_path))
    validate(cfg)

    out = os.path.abspath(args.out)
    if os.path.exists(out):
        shutil.rmtree(out)
    os.makedirs(out)
    render(cfg, out)

    print('\n构建完成：' + out)
    print('团队：%s ｜ 场景预设：%s ｜ 版本：v%s' % (
        cfg['brand']['name'], cfg.get('preset') or 'custom',
        cfg.get('deployment', {}).get('version') or 1))
    print('下一步：把 dist/ 发布为静态应用，然后把实际访问地址回填到配置里的 workspace.appUrl 再构建一次。')


if __name__ == '__main__':
    main()
