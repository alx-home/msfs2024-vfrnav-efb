add_subdirectory(ts)
add_subdirectory(Tablet)

set(COMPILE_OPTIONS
    "-DWIN32_LEAN_AND_MEAN"
)

if(WATCH_MODE)
    list(APPEND COMPILE_OPTIONS
        "-DWATCH_MODE"
    )
endif()

if(BUILD_TESTING)
    add_executable(http_session_test tests/HttpSessionTest.cpp Server/HttpSession.cpp)
    target_compile_features(http_session_test PRIVATE cxx_std_23)
    # clang-tidy defines __clang_analyzer__, which makes Catch2 switch TEST_CASE to an
    # experimental static-analysis macro whose DummyUse registration is flagged as throwing.
    target_compile_definitions(http_session_test PRIVATE CATCH_CONFIG_NO_EXPERIMENTAL_STATIC_ANALYSIS_SUPPORT)
    target_link_libraries(http_session_test PRIVATE alx-home::jspronet alx-home::windows Catch2::Catch2WithMain)
    target_include_directories(http_session_test PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}")
    catch_discover_tests(http_session_test TEST_PREFIX "http_session_test::")

    add_executable(efb_connections_test tests/EFBConnectionsTest.cpp)
    target_compile_features(efb_connections_test PRIVATE cxx_std_23)
    target_compile_definitions(efb_connections_test PRIVATE CATCH_CONFIG_NO_EXPERIMENTAL_STATIC_ANALYSIS_SUPPORT)
    target_link_libraries(efb_connections_test PRIVATE
        Catch2::Catch2WithMain alx-home::json alx-home::jsprocpp vfrnav::window)
    alx_home_json_instantiate(efb_connections_test)
    include(Catch)
    catch_discover_tests(efb_connections_test TEST_PREFIX "efb_connections_test::")
endif()

set(SOURCES
    main.cpp
    main.rc

    Main/Main.cpp

    Base64Utils.cpp

    Window/template/Window.cpp

    Server/Server.cpp
    Server/HttpSession.cpp

    Server/WebSockets/EFBWebSocket.cpp

    SimConnect/FacilityData/AirportFacility.cpp
    SimConnect/FacilityData/Waypoint.cpp
    SimConnect/SimConnect.cpp
    SimConnect/SimConnectInterface.cpp
    SimConnect/Utils/StaticCast.cpp

    Window/template/Bindings/Files.cpp
    Window/template/Bindings/log.cpp
)

win32_executable(TARGET_NAME server
    FILES
        ${SOURCES}

    COMPILE_OPTIONS
        "${COMPILE_OPTIONS}"
)

add_subdirectory(Tablet/CompiledRig)
target_sources(server PRIVATE "${TABLET_RIG_RC}")
add_dependencies(server tablet_compiled_rig)

alx_home_json_instantiate(server)

target_link_libraries(server
    PRIVATE
        alx-home::webview
        alx-home::json
        alx-home::jsprocpp
        vfrnav::common
        vfrnav::window
        msfs_sdk
        Dwmapi
        Bcrypt
        alx-home::jspronet
        tablet_fleet
        tablet_rig
        tablet_vfs
)

if(NOT WATCH_MODE)
    target_link_libraries(server
        PRIVATE
            server_resources
    )
endif()

set(MAJOR_VERSION 1)
set(MINOR_VERSION 0)
set(REVISION 0)

set(VERSION ${MAJOR_VERSION}.${MINOR_VERSION}.${REVISION})

set_target_properties(server PROPERTIES VERSION ${MAJOR_VERSION})
set_target_properties(server PROPERTIES SOVERSION ${MAJOR_VERSION}.${MINOR_VERSION})
set_target_properties(server PROPERTIES OUTPUT_NAME "msfs2024-vfrnav_server")

# PACKAGER
if(NOT WATCH_MODE)
    package(TARGET_NAME server_resources
        APP_RESOURCES
            EFB_RESOURCES vfrnav_efb
            MAIN_WINDOW_RESOURCES server_app
            TASKBAR_WINDOW_RESOURCES server_taskbar
            TASKBAR_TOOLTIP_WINDOW_RESOURCES server_taskbar_tooltip
    )
endif()