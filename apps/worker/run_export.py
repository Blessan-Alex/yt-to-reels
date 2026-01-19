import argparse
import os
import sys
from export import run_export_job

def main():
    parser = argparse.ArgumentParser(description='Export Worker Runner')
    parser.add_argument('--jobId', required=True, help='Job ID')
    parser.add_argument('--exportId', required=True, help='Export ID')
    parser.add_argument('--clipId', required=True, help='Clip ID')
    
    args = parser.parse_args()
    
    # Debug logging
    with open("data/worker_spawn_debug.log", "a") as f:
        f.write(f"Spawned export: {args.exportId}\n")
    
    # Environment
    api_base_url = os.environ.get('NEXT_BASE_URL', 'http://localhost:3000')
    
    run_export_job(args.jobId, args.exportId, args.clipId, api_base_url)

if __name__ == "__main__":
    main()
