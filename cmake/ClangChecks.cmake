# Build-time clang-tidy and clangd checks for the first-party VFRNav targets.
#
# The dependencies fetched through `cmake/dependencies.cmake` keep their own lint integration;
# only the project targets listed in `VFRNAV_CLANG_CHECK_TARGETS` are checked here.

# --- clang-tidy integration -------------------------------------------------------------------
#
# `VFRNAV_CLANG_TIDY` runs clang-tidy on every first-party translation unit as part of the normal
# compilation through the `CXX_CLANG_TIDY` target property, using the repository's `.clang-tidy`.
# `WarningsAsErrors: "*"` makes every finding a build error. `VFRNAV_CLANG_TIDY_STRICT=OFF` is an
# escape hatch for local experiments only.
option(VFRNAV_CLANG_TIDY "Run clang-tidy on VFRNav targets as part of compilation" ON)
option(VFRNAV_CLANG_TIDY_STRICT "Treat clang-tidy diagnostics as build errors" ON)
set(VFRNAV_CLANG_TIDY_COMMAND "" CACHE INTERNAL "clang-tidy command line applied by vfrnav_enable_clang_checks")
if(VFRNAV_CLANG_TIDY AND CMAKE_GENERATOR MATCHES "Ninja|Makefiles")
    # clang-tidy reads its compiler flags from the compilation database in `-p` mode. Direct
    # mode (CMake passing the compiler command line after `--`) does not support the MSFS
    # clang-cl WASM target's arguments reliably.
    set(CMAKE_EXPORT_COMPILE_COMMANDS ON)
endif()
if(VFRNAV_CLANG_TIDY AND NOT CMAKE_GENERATOR MATCHES "Ninja|Makefiles")
    message(WARNING
        "VFRNAV_CLANG_TIDY=ON needs a Ninja or Makefiles generator for compile_commands.json; "
        "disabling clang-tidy")
    set(VFRNAV_CLANG_TIDY OFF)
endif()
if(VFRNAV_CLANG_TIDY)
    # Versioned names first: an older unversioned clang-tidy does not understand every option in
    # `.clang-tidy` and reports false positives.
    find_program(VFRNAV_CLANG_TIDY_EXECUTABLE NAMES clang-tidy-22 clang-tidy)
    if(NOT VFRNAV_CLANG_TIDY_EXECUTABLE)
        message(WARNING "VFRNAV_CLANG_TIDY=ON but clang-tidy was not found; disabling clang-tidy")
        set(VFRNAV_CLANG_TIDY OFF)
    else()
        execute_process(
            COMMAND "${VFRNAV_CLANG_TIDY_EXECUTABLE}" --version
            OUTPUT_VARIABLE _vfrnav_clang_tidy_version
            ERROR_QUIET OUTPUT_STRIP_TRAILING_WHITESPACE)
        string(REGEX MATCH "LLVM version ([0-9]+)" _vfrnav_clang_tidy_match
            "${_vfrnav_clang_tidy_version}")
        set(_vfrnav_clang_tidy_major "${CMAKE_MATCH_1}")
        if(NOT _vfrnav_clang_tidy_match OR NOT _vfrnav_clang_tidy_major MATCHES "^[0-9]+$"
           OR _vfrnav_clang_tidy_major LESS 22)
            message(WARNING
                "VFRNAV_CLANG_TIDY=ON but ${VFRNAV_CLANG_TIDY_EXECUTABLE} is not LLVM 22 or newer; "
                "disabling clang-tidy")
            set(VFRNAV_CLANG_TIDY OFF)
        endif()
    endif()
    if(VFRNAV_CLANG_TIDY)
        set(_vfrnav_clang_tidy
            "${VFRNAV_CLANG_TIDY_EXECUTABLE}"
            "--config-file=${CMAKE_SOURCE_DIR}/.clang-tidy"
            "--header-filter=^${CMAKE_SOURCE_DIR}[\\\\/](common|installer|packager|server|tests|vfrnav_efb|window)[\\\\/]")
        if(MSVC)
            # CMake runs clang-tidy in clang-cl mode for MSVC compile commands; spell out the
            # exception model so headers using try/catch parse correctly. The compilation database
            # already carries each target's compiler mode and flags.
            list(APPEND _vfrnav_clang_tidy "--extra-arg-before=/EHsc")
        else()
            list(APPEND _vfrnav_clang_tidy "--extra-arg=-Wno-error=unknown-warning-option")
        endif()
        if(NOT VFRNAV_CLANG_TIDY_STRICT)
            list(APPEND _vfrnav_clang_tidy "--warnings-as-errors=-*")
        endif()
        # Read compiler arguments from the compilation database. Among other benefits this keeps
        # clang-tidy independent from compiler launchers and wrapper scripts.
        list(APPEND _vfrnav_clang_tidy "-p" "${CMAKE_BINARY_DIR}")
        set(VFRNAV_CLANG_TIDY_COMMAND "${_vfrnav_clang_tidy}" CACHE INTERNAL "clang-tidy command line applied by vfrnav_enable_clang_checks")
        message(STATUS "VFRNav: clang-tidy enabled (${VFRNAV_CLANG_TIDY_EXECUTABLE}, strict=${VFRNAV_CLANG_TIDY_STRICT})")
    endif()
endif()

# --- clangd integration -----------------------------------------------------------------------
#
# `VFRNAV_CLANGD` runs `clangd --check` on every first-party translation unit as part of the
# build, through a custom target each checked target depends on. Any diagnostic fails the build,
# exactly like clang-tidy.
option(VFRNAV_CLANGD "Check VFRNav targets with clangd as part of the build" ON)
set(VFRNAV_CLANGD_COMMAND "" CACHE INTERNAL "clangd executable used by vfrnav_enable_clangd")
set(VFRNAV_CLANGD_HEADER_DEPENDS "" CACHE INTERNAL "VFRNav headers a clangd stamp depends on")
if(VFRNAV_CLANGD)
    find_program(VFRNAV_CLANGD_EXECUTABLE NAMES clangd-22 clangd)
    if(NOT VFRNAV_CLANGD_EXECUTABLE)
        message(WARNING "VFRNAV_CLANGD=ON but clangd was not found; disabling clangd checks")
        set(VFRNAV_CLANGD OFF)
    else()
        execute_process(
            COMMAND "${VFRNAV_CLANGD_EXECUTABLE}" --version
            OUTPUT_VARIABLE _vfrnav_clangd_version
            ERROR_QUIET OUTPUT_STRIP_TRAILING_WHITESPACE)
        string(REGEX MATCH "clangd version ([0-9]+)" _vfrnav_clangd_match
            "${_vfrnav_clangd_version}")
        set(_vfrnav_clangd_major "${CMAKE_MATCH_1}")
        if(NOT _vfrnav_clangd_match OR NOT _vfrnav_clangd_major MATCHES "^[0-9]+$"
           OR _vfrnav_clangd_major LESS 22)
            message(WARNING
                "VFRNAV_CLANGD=ON but ${VFRNAV_CLANGD_EXECUTABLE} is not LLVM 22 or newer; "
                "disabling clangd checks")
            set(VFRNAV_CLANGD OFF)
        elseif(NOT CMAKE_GENERATOR MATCHES "Ninja|Makefiles")
            message(WARNING
                "VFRNAV_CLANGD=ON needs a Ninja or Makefiles generator for compile_commands.json; "
                "disabling clangd checks")
            set(VFRNAV_CLANGD OFF)
        endif()
    endif()
    if(VFRNAV_CLANGD)
        set(CMAKE_EXPORT_COMPILE_COMMANDS ON)
        file(GLOB_RECURSE _vfrnav_clangd_header_depends CONFIGURE_DEPENDS
            "${CMAKE_SOURCE_DIR}/common/*.h" "${CMAKE_SOURCE_DIR}/common/*.hpp" "${CMAKE_SOURCE_DIR}/common/*.inl"
            "${CMAKE_SOURCE_DIR}/installer/*.h" "${CMAKE_SOURCE_DIR}/installer/*.hpp" "${CMAKE_SOURCE_DIR}/installer/*.inl"
            "${CMAKE_SOURCE_DIR}/packager/*.h" "${CMAKE_SOURCE_DIR}/packager/*.hpp" "${CMAKE_SOURCE_DIR}/packager/*.inl"
            "${CMAKE_SOURCE_DIR}/server/*.h" "${CMAKE_SOURCE_DIR}/server/*.hpp" "${CMAKE_SOURCE_DIR}/server/*.inl"
            "${CMAKE_SOURCE_DIR}/tests/*.h" "${CMAKE_SOURCE_DIR}/tests/*.hpp" "${CMAKE_SOURCE_DIR}/tests/*.inl"
            "${CMAKE_SOURCE_DIR}/vfrnav_efb/comm_wasm/src/*.h" "${CMAKE_SOURCE_DIR}/vfrnav_efb/comm_wasm/src/*.hpp" "${CMAKE_SOURCE_DIR}/vfrnav_efb/comm_wasm/src/*.inl"
            "${CMAKE_SOURCE_DIR}/window/*.h" "${CMAKE_SOURCE_DIR}/window/*.hpp" "${CMAKE_SOURCE_DIR}/window/*.inl")
        set(VFRNAV_CLANGD_COMMAND "${VFRNAV_CLANGD_EXECUTABLE}" CACHE INTERNAL "clangd executable used by vfrnav_enable_clangd")
        set(VFRNAV_CLANGD_HEADER_DEPENDS "${_vfrnav_clangd_header_depends}" CACHE INTERNAL "VFRNav headers a clangd stamp depends on")
        message(STATUS "VFRNav: clangd checks enabled (${VFRNAV_CLANGD_EXECUTABLE})")
    endif()
endif()

function(vfrnav_enable_clangd target)
    if(NOT VFRNAV_CLANGD_COMMAND)
        return()
    endif()
    get_target_property(_sources ${target} SOURCES)
    if(NOT _sources)
        return()
    endif()
    get_target_property(_target_source_dir ${target} SOURCE_DIR)
    set(_stamps "")
    foreach(_source IN LISTS _sources)
        if(NOT _source MATCHES "\\.(cpp|cc|cxx|c)$")
            continue()
        endif()
        if(_source MATCHES "\\$<")
            continue()
        endif()
        if(IS_ABSOLUTE "${_source}")
            set(_abs_source "${_source}")
        else()
            set(_abs_source "${_target_source_dir}/${_source}")
        endif()
        get_filename_component(_abs_source "${_abs_source}" ABSOLUTE)
        # Generated sources (Resources.cpp, TemplateResources.cpp, ...) are not linted.
        if(_abs_source MATCHES "^${CMAKE_BINARY_DIR}[\\\\/]")
            continue()
        endif()
        file(RELATIVE_PATH _relative "${CMAKE_SOURCE_DIR}" "${_abs_source}")
        set(_stamp "${CMAKE_BINARY_DIR}/vfrnav-clangd/${target}/${_relative}.stamp")
        list(APPEND _stamps "${_stamp}")
        add_custom_command(
            OUTPUT "${_stamp}"
            COMMAND "${CMAKE_COMMAND}"
                    "-DVFRNAV_CLANGD=${VFRNAV_CLANGD_COMMAND}"
                    "-DVFRNAV_SOURCE=${_abs_source}"
                    "-DVFRNAV_CDB_DIR=${CMAKE_BINARY_DIR}"
                    "-DVFRNAV_STAMP=${_stamp}"
                    -P "${CMAKE_CURRENT_FUNCTION_LIST_DIR}/ClangdCheck.cmake"
            DEPENDS "${_abs_source}" "${CMAKE_BINARY_DIR}/compile_commands.json"
                    ${VFRNAV_CLANGD_HEADER_DEPENDS}
            COMMENT "clangd ${_relative}"
            VERBATIM)
    endforeach()
    if(NOT _stamps)
        return()
    endif()
    add_custom_target(vfrnav_clangd_${target} DEPENDS ${_stamps})
    add_dependencies(${target} vfrnav_clangd_${target})
endfunction()

function(vfrnav_enable_clang_checks target)
    if(VFRNAV_CLANG_TIDY_COMMAND)
        set_target_properties(${target} PROPERTIES CXX_CLANG_TIDY "${VFRNAV_CLANG_TIDY_COMMAND}")
    endif()
    vfrnav_enable_clangd(${target})
endfunction()
