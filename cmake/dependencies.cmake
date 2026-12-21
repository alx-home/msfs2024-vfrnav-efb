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
    GIT_TAG 14ba41999243d3308aede223c2f46a5a053042a3
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::build_tools")
FetchContent_Declare(
    build_tools
    GIT_REPOSITORY https://github.com/alx-home/build_tools
    GIT_TAG 0446199aa96f0b299eb79a92aaeb27c98eb41143
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::cpp_utils")
FetchContent_Declare(
    cpp_utils
    GIT_REPOSITORY https://github.com/alx-home/cpp_utils
    GIT_TAG fe1e8c9f717f50d94de87a029e528324100f5a16
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::webview")
FetchContent_Declare(
    webview
    GIT_REPOSITORY https://github.com/alx-home/webview
    GIT_TAG 06a5287561b4a18e4851e71f90fb29dc60674914
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::json")
FetchContent_Declare(
    json
    GIT_REPOSITORY https://github.com/alx-home/json
    GIT_TAG cb861cf35b1a9ff7548074a9c1b94a010b5e4bfd
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::jsprocpp")
FetchContent_Declare(
    promise
    GIT_REPOSITORY https://github.com/alx-home/JSProCpp
    GIT_TAG 73a3c95a497b3abafc5e80ab9b98952baf65a2da
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::jspronet")
FetchContent_Declare(
    jspronet
    GIT_REPOSITORY https://github.com/alx-home/JSProNet.git
    GIT_TAG a57f631462f793b1e43035a60ca34ca24bc3a081
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::windows")
FetchContent_Declare(
    windows
    GIT_REPOSITORY https://github.com/alx-home/windows
    GIT_TAG 82cf99cf2bcc642da25a2e9ced84b71d6a2b6471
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
set(JSPRONET_BUILD_TESTS ${BUILD_TESTING})
# The root compilation database is the only one clangd reads (see `.clangd`), so the JSProNet
# examples must be configured here too; otherwise clangd infers a library command for
# `submodules/JSProNet/examples/*.cpp` and cannot find the alx-home/json headers.
set(JSPRONET_BUILD_EXAMPLES ON CACHE BOOL "Build the JSProNet examples")
FetchContent_MakeAvailable(upx build_tools cpp_utils windows promise jspronet json webview ts_utils)

