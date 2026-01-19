"""
Semantic Search Helper (Phase 9)

This script:
1. Loads pre-computed embeddings from embeddings.npy
2. Embeds the query with the same model
3. Computes cosine similarity
4. Returns top-K results as JSON to stdout
"""

import argparse
import json
import sys
import os
import numpy as np

def cosine_similarity(a, b):
    """Compute cosine similarity between vector a and matrix b."""
    # Normalize vectors
    a_norm = a / (np.linalg.norm(a) + 1e-9)
    b_norm = b / (np.linalg.norm(b, axis=1, keepdims=True) + 1e-9)
    return np.dot(b_norm, a_norm)

def main():
    parser = argparse.ArgumentParser(description='Semantic Search')
    parser.add_argument('--jobId', required=True, help='Job ID')
    parser.add_argument('--embeddingsPath', required=True, help='Path to embeddings.npy')
    parser.add_argument('--query', required=True, help='Search query')
    parser.add_argument('--topK', type=int, default=10, help='Number of results')
    args = parser.parse_args()
    
    # Validate embeddings file exists
    if not os.path.exists(args.embeddingsPath):
        print(json.dumps({
            "results": [],
            "error": f"Embeddings file not found: {args.embeddingsPath}"
        }))
        return
    
    # Load embeddings
    try:
        embeddings = np.load(args.embeddingsPath)
    except Exception as e:
        print(json.dumps({
            "results": [],
            "error": f"Failed to load embeddings: {str(e)}"
        }))
        return
    
    # Load model and embed query
    try:
        from sentence_transformers import SentenceTransformer
        model = SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')
        query_embedding = model.encode(args.query, convert_to_numpy=True)
    except ImportError:
        print(json.dumps({
            "results": [],
            "error": "sentence-transformers not installed"
        }))
        return
    except Exception as e:
        print(json.dumps({
            "results": [],
            "error": f"Failed to embed query: {str(e)}"
        }))
        return
    
    # Compute similarity scores
    similarities = cosine_similarity(query_embedding, embeddings)
    
    # Get top-K indices
    top_k = min(args.topK, len(similarities))
    top_indices = np.argsort(similarities)[::-1][:top_k]
    
    results = []
    for idx in top_indices:
        score = float(similarities[idx])
        if score > 0:  # Only include positive scores
            results.append({
                "embeddingIndex": int(idx),
                "score": round(score, 4)
            })
    
    print(json.dumps({"results": results}))

if __name__ == "__main__":
    main()
