#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""团队进展同频 · 群机器人提醒（企业微信 / 飞书 / 钉钉）

只做一件事：从云数据库读出「今天谁还没填」，按渠道格式发到群机器人。

用法：
    python scripts/notify.py --config dist/notify.config.json --mode preview
    python scripts/notify.py --config dist/notify.config.json --mode send

安全边界：
  · 不模拟点击任何桌面客户端，不读取本地聊天记录；
  · 只调用使用者自己配置的企业官方群机器人 Webhook；
  · 手机号仅用于 @ 提醒，不落盘、不上传第三方。
"""

import argparse
import datetime as dt
import json
import os
import sys
import urllib.parse
import urllib.request

CHANNELS = ('wecom', 'feishu', 'dingtalk')


def load(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def api_get(endpoint, key, table, query=''):
    url = '%s/.cloud/database/rest/%s?%s' % (
        str(endpoint).rstrip('/'), table, query)
    req = urllib.request.Request(url, headers={
        'x-wb-webapp-access-key': str(key or ''),
        'User-Agent': 'team-pulse-notify/1.0'
    })
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode('utf-8'))


def post_json(url, payload):
    data = json.dumps(payload, ensure_ascii=False).encode('utf-8')
    req = urllib.request.Request(url, data=data,
                                 headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read().decode('utf-8', 'ignore')


def collect(cfg):
    endpoint = cfg.get('endpoint')
    key = cfg.get('publishable_key')
    if not endpoint or not key:
        raise RuntimeError('配置缺少 endpoint / publishable_key')
    today = dt.date.today().isoformat()
    daily = api_get(endpoint, key, 'progress_daily_items',
                    'select=author_key,day&day=eq.' + today + '&limit=2000')
    updates = api_get(endpoint, key, 'progress_project_updates',
                      'select=author_key,day&day=eq.' + today + '&limit=2000')
    filled = set()
    for row in (daily or []) + (updates or []):
        if isinstance(row, dict) and row.get('author_key'):
            filled.add(str(row['author_key']))
    people = cfg.get('name_to_mobile') or {}
    excluded = set(cfg.get('exclude_names') or [])
    missing = [n for n in people if n not in filled and n not in excluded]
    return filled, missing, people


def build(cfg, missing, people):
    title = cfg.get('team_name') or '团队进展同步'
    url = cfg.get('app_url') or ''
    if not missing:
        text = '✅ %s：今天所有人都已填写，辛苦各位。' % title
    else:
        text = ('⏰ %s 提醒\n今天还有 %d 位同事没填进展：%s\n'
                '花一分钟记一句，让大家的进度都能被看见。'
                % (title, len(missing), '、'.join(missing)))
    if url:
        text += '\n打开填写：' + url
    mobiles = [people[n] for n in missing if people.get(n)]

    ch = cfg.get('channel')
    if ch == 'wecom':
        payload = {'msgtype': 'text', 'text': {
            'content': text,
            'mentioned_mobile_list': mobiles
        }}
    elif ch == 'dingtalk':
        payload = {'msgtype': 'markdown', 'markdown': {
            'title': title + ' 提醒',
            'text': '### ' + title + ' 提醒\n\n' + text
        }, 'at': {'atMobiles': mobiles, 'isAtAll': False}}
    elif ch == 'feishu':
        # 飞书自定义机器人按 open_id @ 人；这里用纯文本 + 姓名，避免误 @
        payload = {'msg_type': 'text', 'content': {'text': text}}
    else:
        raise RuntimeError('不支持的 channel：%s（可用：%s）' % (ch, '/'.join(CHANNELS)))
    return payload


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--config', required=True)
    ap.add_argument('--mode', choices=('preview', 'send'), default='preview')
    args = ap.parse_args()

    cfg = load(args.config)
    if cfg.get('workdays_only') and dt.date.today().weekday() >= 5:
        print('今天是周末，按配置跳过。')
        return
    webhook = cfg.get('webhook') or ''
    if not webhook.startswith('https://'):
        raise RuntimeError('webhook 未配置或格式不对')

    filled, missing, people = collect(cfg)
    payload = build(cfg, missing, people)
    print('已填：%d 人 ｜ 未填：%s' % (len(filled), '、'.join(missing) or '无'))
    if args.mode == 'preview':
        print('\n--- 消息预览 ---\n' + json.dumps(payload, ensure_ascii=False, indent=2))
        return
    print(post_json(webhook, payload))
    print('已发送。')


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        print('[失败] %s: %s' % (type(e).__name__, e), file=sys.stderr)
        sys.exit(1)
