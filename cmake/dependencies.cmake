include(FetchContent)

if(BUILD_TESTING)
    FetchContent_Declare(
        Catch2
        GIT_REPOSITORY https://github.com/catchorg/Catch2.git
        GIT_TAG v3.5.2
        GIT_SHALLOW TRUE
    )
    FetchContent_MakeAvailable(Catch2)
    list(APPEND CMAKE_MODULE_PATH "${catch2_SOURCE_DIR}/extras")
    include(Catch)
endif()

list(APPEND CMAKE_MODULE_PATH "${CMAKE_SOURCE_DIR}/cmake/modules")

find_package(MSFS_SDK MODULE REQUIRED)

message(STATUS "Fetching alx-home::ts-utils")
FetchContent_Declare(
    ts_utils
    GIT_REPOSITORY https://github.com/alx-home/ts-utils
    GIT_TAG 80a6b61d1ea5f4677b9c09cc6b905c98d99f3acf
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::build_tools")
FetchContent_Declare(
    build_tools
    GIT_REPOSITORY https://github.com/alx-home/build_tools
    GIT_TAG 532417d71fdafad1c6194a320a68db284487278c
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::cpp_utils")
FetchContent_Declare(
    cpp_utils
    GIT_REPOSITORY https://github.com/alx-home/cpp_utils
    GIT_TAG e58c80fb5c95cd800716497be61d48814cbed3d9
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::webview")
FetchContent_Declare(
    webview
    GIT_REPOSITORY https://github.com/alx-home/webview
    GIT_TAG ade14329fe51fef4775909ff1b53e269a03bd5d5
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::json")
FetchContent_Declare(
    json
    GIT_REPOSITORY https://github.com/alx-home/json
    GIT_TAG 9aad0d4f6b0841d331055cf621a32498645f46e6
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::jsprocpp")
FetchContent_Declare(
    promise
    GIT_REPOSITORY https://github.com/alx-home/JSProCpp
    GIT_TAG 7cd33229cd6d92da2cf66af49be2ab82be0b7ebb
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::jspronet")
FetchContent_Declare(
    jspronet
    GIT_REPOSITORY https://github.com/alx-home/JSProNet.git
    GIT_TAG 067d0b276f4b2daf9ab6993cfde4f6ef56b11204
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::windows")
FetchContent_Declare(
    windows
    GIT_REPOSITORY https://github.com/alx-home/windows
    GIT_TAG 5c23264b5cacb79490ca6aab759a2f7dcaeff5a6
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching upx...")
FetchContent_Declare(
    upx
    GIT_REPOSITORY https://github.com/upx/upx.git
    GIT_TAG v5.3.0
    GIT_SHALLOW TRUE
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching zlib...")
FetchContent_Declare(
    zlib
    GIT_REPOSITORY https://github.com/madler/zlib.git
    GIT_TAG v1.3.1
    GIT_SHALLOW TRUE
    GIT_PROGRESS TRUE
)

FetchContent_MakeAvailable(zlib)

# @TODO first configure failed...
set(UPX_CONFIG_CMAKE_DISABLE_TEST ON)
# UPX prefers its persisted option cache, even on subsequent reconfigurations.
set(UPX_CACHE_VALUE_UPX_CONFIG_CMAKE_DISABLE_TEST ON)
# JSProNet only declares its transport test option when it is the top-level project, and JSProCpp
# defaults its tests off as a dependency. Force both off so the vfrnav build and vfrnav_tests only
# ever cover first-party tests, never the dependency suites.
set(JSPRONET_BUILD_TESTS OFF CACHE BOOL "Disable JSProNet tests in the vfrnav build" FORCE)
set(JSPROCPP_BUILD_TESTS OFF CACHE BOOL "Disable JSProCpp tests in the vfrnav build" FORCE)
# The root compilation database is the only one clangd reads (see `.clangd`), so the JSProNet
# examples must be configured here too; otherwise clangd infers a library command for
# `submodules/JSProNet/examples/*.cpp` and cannot find the alx-home/json headers.
FetchContent_MakeAvailable(upx build_tools cpp_utils windows promise jspronet json webview ts_utils)

# JSProNet defines these test harnesses unconditionally, even with JSPRONET_BUILD_TESTS=OFF.
# Keep them out of the vfrnav ALL build so no JSProNet test executable is built by default.
foreach(VFRNAV_JSPRONET_HARNESS security_server security_server_secure)
    if(TARGET ${VFRNAV_JSPRONET_HARNESS})
        set_target_properties(${VFRNAV_JSPRONET_HARNESS} PROPERTIES EXCLUDE_FROM_ALL TRUE)
    endif()
endforeach()

