---
applyTo: "**/*.{c,cc,cpp,cxx,h,hh,hpp,hxx,inl}"
---

# C++ / C formatting and structure

Follow these rules whenever writing or editing native code in this repository.

## Lay out control flow for scanning

- Put a blank line between consecutive `if`, `for`, `while`, `switch`, or `try` blocks. This also applies when a block is followed by a separate statement.
- Put a blank line between distinct functional lines and statements, including consecutive declarations, calls, assignments, and `return`/`throw`/`continue`/`break` transfers.
- Inside a short, single-purpose block such as a simple validation `if`, keep a straight-line call followed by `continue`, `return`, `break`, or `throw` adjacent; do not add a blank line inside that tiny block merely to separate the call from its transfer.
- Use a blank line after a closing brace before the next unrelated statement or block. Keep `else`, `catch`, and `while` attached to the closing brace they belong to.
- Do not add blank lines inside initializer lists, argument lists, or a multi-line expression where they would split one logical construct.
- Apply the spacing when editing an existing file as well as when creating a file; do not reformat unrelated regions of the file.

Example:

```cpp
if (value == '/' && Peek(1) == '/') {
   SkipLineComment();
   continue;
}

if (value == '"' || value == '\'') {
   SkipQuoted(value);
   continue;
}

auto result = Compute();

return result;
```

## Structure C++ code

- Prefer cohesive classes with single responsibilities and small, named member functions over large free-function implementations.
- Split logic into separate source/header files.
- Keep shared public contracts in headers and implementation details private in `.cpp` files.
- Write new code against C++23 (`cxx_std_23`).
- Avoid introducing dependencies from reusable library tools back to the host application's namespace or product name.

## Keep JSON explicit instantiation consistent

- Declare central parser/serializer implementations with direct standard syntax:

```cpp
extern template void js::JsonImpl<ns::Type>();
```

- Use a fully qualified type name so the adapter can emit the definition from the defining header.
- Implement each declared type once: either let the opt-in CMake generation helper emit `template void js::JsonImpl<...>();`, or write that definition manually in one chosen translation unit. Never compile both for the same type.
