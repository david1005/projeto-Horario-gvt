#!/usr/bin/env python3
"""Script para iniciar o servidor uvicorn com PYTHONPATH correto"""

import os
import sys
import uvicorn

# Adicionar o diretório backend ao PYTHONPATH
backend_dir = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, backend_dir)

if __name__ == "__main__":
    uvicorn.run(
        "app.main:app",
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "8000")),
        reload=False
    )
