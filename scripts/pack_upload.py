#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 WorkBuddy 开放平台上架用的扁平技能包（zip）。

为什么需要扁平包：
  WorkBuddy 技能市场对 zip 有硬性要求 ——
    1) 解压后根层必须直接看到 SKILL.md，不能再套一层 skill 名目录；
    2) 目录最多两级（根目录 / 二级目录 / 文件），不允许 app/assets/x 这类嵌套；
    3) 只认 references/、scripts/、templates/ 三类二级目录；
    4) 总大小 ≤ 3MB。
  仓库为了方便浏览保留了 app/、templates/presets/ 等结构，这里在打包时压平，
  并通过 init_workspace.py / make_icons.py 里的 FLAT 探测保持一份脚本两种布局可用。

用法：
    python scripts/pack_upload.py            # 输出 ../team-pulse-builder-upload/ 和 ../team-pulse-builder.zip
    python scripts/pack_upload.py --out D:\\out --zip D:\\out\\team-pulse-builder.zip
"""

import argparse
import os
import shutil
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# 上传包不带的开发文件
SKIP_SCRIPTS = {'pack_upload.py'}
REQUIRED_FIELDS = ('name', 'display_name', 'display_name_en', 'description',
                   'description_zh', 'description_en', 'version', 'author')


def copy_tree_files(src, dst):
    os.makedirs(dst, exist_ok=True)
    for fn in sorted(os.listdir(src)):
        p = os.path.join(src, fn)
        if os.path.isfile(p):
            shutil.copy2(p, os.path.join(dst, fn))


def build(out):
    if os.path.exists(out):
        shutil.rmtree(out)
    os.makedirs(out)

    # 1) SKILL.md 放包根层
    shutil.copy2(os.path.join(ROOT, 'SKILL.md'), os.path.join(out, 'SKILL.md'))

    # 2) references/
    copy_tree_files(os.path.join(ROOT, 'references'), os.path.join(out, 'references'))

    # 3) scripts/（去掉开发专用的打包脚本自身）
    sc_out = os.path.join(out, 'scripts')
    os.makedirs(sc_out)
    for fn in sorted(os.listdir(os.path.join(ROOT, 'scripts'))):
        if fn in SKIP_SCRIPTS or not fn.endswith('.py'):
            continue
        shutil.copy2(os.path.join(ROOT, 'scripts', fn), os.path.join(sc_out, fn))

    # 4) templates/：应用模板 + 预设 + 配置样例 + 素材（全部压到同一层）
    tp_out = os.path.join(out, 'templates')
    os.makedirs(tp_out)
    app = os.path.join(ROOT, 'app')
    for fn in ('index.html', 'styles.css', 'app.js', 'sw.js', 'manifest.webmanifest'):
        shutil.copy2(os.path.join(app, fn), os.path.join(tp_out, fn))
    shutil.copy2(os.path.join(ROOT, 'config.example.json'), os.path.join(tp_out, 'config.example.json'))
    for fn in sorted(os.listdir(os.path.join(ROOT, 'templates', 'presets'))):
        if fn.endswith('.json'):
            shutil.copy2(os.path.join(ROOT, 'templates', 'presets', fn),
                         os.path.join(tp_out, 'presets-' + fn))
    assets = os.path.join(app, 'assets')
    for fn in sorted(os.listdir(assets)):
        if fn.endswith(('.b64', '.svg')):  # 二进制 PNG 由 .b64 在构建时还原，pack 只带文本
            shutil.copy2(os.path.join(assets, fn), os.path.join(tp_out, 'assets-' + fn))


def make_zip(out, zpath):
    if os.path.exists(zpath):
        os.remove(zpath)
    with zipfile.ZipFile(zpath, 'w', zipfile.ZIP_DEFLATED) as z:
        for dp, dn, fn in os.walk(out):
            dn.sort()
            for f in sorted(fn):
                full = os.path.join(dp, f)
                rel = os.path.relpath(full, out).replace('\\', '/')
                z.write(full, rel)


def preflight(out, zpath):
    errors = []
    with zipfile.ZipFile(zpath) as z:
        names = z.namelist()
        if 'SKILL.md' not in names:
            errors.append('zip 根层没有 SKILL.md')
        for n in names:
            depth = n.count('/')
            if depth > 1:
                errors.append('目录超过两级：' + n)
            top = n.split('/')[0]
            if depth == 1 and top not in ('references', 'scripts', 'templates'):
                errors.append('非白名单二级目录：' + n)
            if n.startswith('/') or '..' in n:
                errors.append('非法路径：' + n)
        size = os.path.getsize(zpath)
        if size > 3 * 1024 * 1024:
            errors.append('zip 超过 3MB：%.1f MB' % (size / 1048576.0))
        text = z.read('SKILL.md').decode('utf-8')
        fm = text.split('---', 2)[1] if text.startswith('---') else ''
        for f in REQUIRED_FIELDS:
            if (f + ':') not in fm:
                errors.append('frontmatter 缺字段：' + f)
    for e in errors:
        print('  [预检失败] ' + e)
    return errors


def main():
    ap = argparse.ArgumentParser(description='生成 WorkBuddy 上架用扁平技能包')
    ap.add_argument('--out', default=os.path.normpath(os.path.join(ROOT, '..', 'team-pulse-builder-upload')))
    ap.add_argument('--zip', default=os.path.normpath(os.path.join(ROOT, '..', 'team-pulse-builder.zip')))
    args = ap.parse_args()

    build(args.out)
    make_zip(args.out, args.zip)
    errs = preflight(args.out, args.zip)
    n = len(zipfile.ZipFile(args.zip).namelist())
    print('上传包目录：' + args.out)
    print('上传 zip  ：%s（%d 个文件，%.0f KB）' % (args.zip, n, os.path.getsize(args.zip) / 1024.0))
    if errs:
        raise SystemExit(1)
    print('预检通过：SKILL.md 在根层 · 最多两级目录 · 必填字段齐全 · ≤3MB')


if __name__ == '__main__':
    main()
