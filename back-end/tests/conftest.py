import os
import sys

# Adiciona a raiz do projeto (back-end/) ao sys.path para que o pytest encontre o pacote 'app'
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
