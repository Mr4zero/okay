#!/usr/bin/env python3
"""OMIRO SEO regression checks. Usage: python3 scripts/seo_validate.py [root]"""
import os,re,sys,json,glob,xml.etree.ElementTree as ET
root=sys.argv[1] if len(sys.argv)>1 else '.'
errors=[]; warnings=[]
html_files=glob.glob(os.path.join(root,'**/*.html'),recursive=True)
titles={}; descs={}
for p in html_files:
 rel=os.path.relpath(p,root); t=open(p,encoding='utf-8',errors='ignore').read()
 if 'noindex' in t: continue
 m=re.search(r'<title>(.*?)</title>',t,re.S)
 if m:
  title=re.sub(r'\s+',' ',m.group(1)).strip(); titles.setdefault(title,[]).append(rel)
  if len(title)>65: warnings.append(f'{rel}: long title {len(title)} chars (queue only, no bulk rewrite)')
 d=re.search(r'<meta[^>]+name="description"[^>]+content="([^"]*)"',t)
 if d: descs.setdefault(d.group(1),[]).append(rel)
 if 'rel="canonical"' not in t: warnings.append(f'{rel}: missing canonical')
 for block in re.findall(r'<script[^>]+type="application/ld\+json"[^>]*>(.*?)</script>',t,re.S|re.I):
  try:
   data=json.loads(block)
   if 'FAQPage' in json.dumps(data): warnings.append(f'{rel}: FAQPage schema present, must be allowlisted and visible matched')
   if '"@type": "Person"' in json.dumps(data) or '"@type":"Person"' in json.dumps(data): warnings.append(f'{rel}: Person schema present, verify real named person')
  except Exception as e: errors.append(f'{rel}: invalid JSON-LD {e}')
 for img in re.findall(r'<img\b[^>]*>',t):
  if 'alt=' not in img: errors.append(f'{rel}: img missing alt')
 # related diversity: keep reading links should not be identical pair sitewide is checked in report generation
for title,paths in titles.items():
 if len(paths)>1: warnings.append(f'duplicate title {title!r}: {paths}')
for desc,paths in descs.items():
 if desc and len(paths)>1: warnings.append(f'duplicate description: {paths}')
for name in ['sitemap.xml','sitemap-core.xml','sitemap-blog.xml','sitemap-guides.xml','sitemap-categories.xml','feed.xml']:
 p=os.path.join(root,name)
 if os.path.exists(p):
  try: ET.parse(p)
  except Exception as e: errors.append(f'{name}: invalid XML {e}')
print(f'HTML files checked: {len(html_files)}')
print(f'Errors: {len(errors)}'); [print('ERROR',e) for e in errors[:100]]
print(f'Warnings: {len(warnings)}'); [print('WARN',w) for w in warnings[:100]]
sys.exit(1 if errors else 0)
