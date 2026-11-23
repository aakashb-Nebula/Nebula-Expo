import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.database.supabase import supabase_manager

sb = supabase_manager.get_client()
for name in ['Thriveni', 'CRI', 'Aqua', 'Kaar', 'Apex']:
    res = sb.table('companies').select('id, name, display_name, legal_name, website, industries, overview').ilike('name', f'%{name}%').execute()
    print("=" * 60)
    print(f"MATCH FOR: {name}")
    for item in res.data:
        print(f"  ID: {item.get('id')}")
        print(f"  Display Name: {item.get('display_name')}")
        print(f"  Industries: {item.get('industries')}")
        print(f"  Overview: {item.get('overview', '')[:160]}...")
        # get operations
        ops = sb.table('company_operations').select('operation_name').eq('company_id', item.get('id')).execute().data
        print(f"  Operations ({len(ops)}): {[o['operation_name'] for o in ops[:5]]}")
        # get products
        prods = sb.table('company_products').select('name').eq('company_id', item.get('id')).execute().data
        print(f"  Products ({len(prods)}): {[p['name'] for p in prods[:5]]}")
        # get technologies
        techs = sb.table('company_technologies').select('technology_name').eq('company_id', item.get('id')).execute().data
        print(f"  Technologies ({len(techs)}): {[t['technology_name'] for t in techs[:5]]}")
