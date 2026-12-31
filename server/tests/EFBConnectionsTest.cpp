/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright (c) 2026 Alexandre GARCIN
 */

#include "../Server/WebSockets/EFBConnections.h"
#include "../Server/WebSockets/Messages/Fuel.h"
#include "../Server/WebSockets/Messages/Messages.h"
#include "../Server/WebSockets/Messages/NavData.h"
#include "../Server/WebSockets/Messages/Pdfs.h"
#include <json/json.h>
#include <catch2/catch_test_macros.hpp>
#include "TestRegistration.h"

#include <cstddef>
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace {
constexpr std::size_t FIRST_CONNECTION_ID{10};
constexpr std::size_t SECOND_CONNECTION_ID{20};
constexpr std::size_t UNKNOWN_CONNECTION_ID{30};
constexpr std::size_t FIRST_REQUESTER_ID{100};
constexpr std::size_t SECOND_REQUESTER_ID{200};
constexpr std::size_t NAV_DATA_ID{7};

struct Socket {
   std::vector<ws::Proxy> messages_{};
   void                   VDispatchMessage(std::size_t id, ws::Message message) {
      ws::Proxy proxy;
      proxy.id_      = id;
      proxy.content_ = std::move(message);
      messages_.push_back(std::move(proxy));
   }
};

ws::msg::Pdf
MakePdf(std::string name, std::string id, std::size_t num_blobs) {
   ws::msg::Pdf pdf;

   pdf.name_      = std::move(name);
   pdf.id_        = std::move(id);
   pdf.num_blobs_ = num_blobs;

   return pdf;
}

ws::msg::ExportPdfs
Batch() {
   ws::msg::ExportPdfs batch;
   batch.pdfs_.push_back(MakePdf("Chart.pdf", "chart-id", 2));

   return batch;
}

ws::msg::PdfBlob
MakeBlob(std::string data, std::size_t document = 0, std::size_t id = 0) {
   ws::msg::PdfBlob blob;
   blob.document_ = document;
   blob.id_       = id;
   blob.data_     = std::move(data);

   return blob;
}
}  // namespace

namespace {
void
EfbConnectionsTest1() {
   EFBConnections<Socket> connections;
   auto                   first  = std::make_shared<Socket>();
   auto                   second = std::make_shared<Socket>();
   connections.Add(FIRST_CONNECTION_ID, first);
   connections.Add(SECOND_CONNECTION_ID, second);

   ws::msg::ExportNav nav;
   ws::msg::NavData   nav_data;

   nav_data.id_   = NAV_DATA_ID;
   nav_data.name_ = "LFPO - LFOX";

   nav.data_.push_back(std::move(nav_data));
   nav.deviation_preset_ = "Compass";

   connections.Send(FIRST_REQUESTER_ID, nav);
   connections.Send(FIRST_REQUESTER_ID, Batch());
   connections.Send(FIRST_REQUESTER_ID, MakeBlob("JVBERi0=", 0, 0));
   connections.Send(FIRST_REQUESTER_ID, MakeBlob("ZW9m", 0, 1));

   REQUIRE(first->messages_.size() == 4);
   REQUIRE(second->messages_.size() == 4);
   for (std::size_t i = 0; i < first->messages_.size(); ++i) {
      CHECK(js::Stringify(first->messages_.at(i)) == js::Stringify(second->messages_.at(i)));
   }
   CHECK(
     std::get<ws::msg::ExportNav>(second->messages_.at(0).content_).data_.at(0).name_
     == "LFPO - LFOX"
   );
   CHECK(
     std::get<ws::msg::ExportNav>(second->messages_.at(0).content_).deviation_preset_ == "Compass"
   );
   CHECK(std::get<ws::msg::PdfBlob>(second->messages_.at(2).content_).data_ == "JVBERi0=");
   CHECK(std::get<ws::msg::PdfBlob>(second->messages_.at(3).content_).id_ == 1);

   connections.Send(FIRST_REQUESTER_ID, ws::msg::GetFuel{});
   CHECK(first->messages_.size() == 5);
   CHECK(second->messages_.size() == 4);
   connections.Remove(FIRST_CONNECTION_ID);
   CHECK(connections.Primary() == second);
   connections.Send(FIRST_REQUESTER_ID, ws::msg::GetFuel{});
   CHECK(second->messages_.size() == 5);
   connections.Remove(SECOND_CONNECTION_ID);
   CHECK(connections.Empty());
}
}  // namespace

test_support::Registrar<&EfbConnectionsTest1> const EFB_CONNECTIONS_TEST1_REGISTRAR{
  "server/tests/EFBConnectionsTest.cpp",
  32,
  "Uploads reach every EFB while ordinary queries use one",
  "[efb][upload]"
};

namespace {
void
EfbConnectionsTest2() {
   EFBConnections<Socket> connections;
   auto                   first  = std::make_shared<Socket>();
   auto                   second = std::make_shared<Socket>();
   connections.Add(FIRST_CONNECTION_ID, first);
   connections.Add(SECOND_CONNECTION_ID, second);
   connections.Send(FIRST_REQUESTER_ID, Batch());
   auto const old_token = first->messages_.back().id_;
   REQUIRE(old_token > 2);
   CHECK_FALSE(connections.Processed(FIRST_CONNECTION_ID, old_token));
   CHECK_FALSE(connections.Processed(FIRST_CONNECTION_ID, old_token));
   CHECK_FALSE(connections.Processed(UNKNOWN_CONNECTION_ID, old_token));
   CHECK(connections.Processed(SECOND_CONNECTION_ID, old_token) == FIRST_REQUESTER_ID);
   CHECK_FALSE(connections.Processed(SECOND_CONNECTION_ID, old_token));

   connections.Send(FIRST_REQUESTER_ID, Batch());
   auto const token = first->messages_.back().id_;
   REQUIRE(token != old_token);
   CHECK_FALSE(connections.Processed(FIRST_CONNECTION_ID, old_token));
   CHECK_FALSE(connections.Processed(SECOND_CONNECTION_ID, old_token));
   CHECK_FALSE(connections.Processed(SECOND_CONNECTION_ID, token));
   CHECK(connections.Processed(FIRST_CONNECTION_ID, token) == FIRST_REQUESTER_ID);
}
}  // namespace

test_support::Registrar<&EfbConnectionsTest2> const EFB_CONNECTIONS_TEST2_REGISTRAR{
  "server/tests/EFBConnectionsTest.cpp",
  77,
  "PDF completion waits for all recipients and rejects stale acknowledgements",
  "[efb][pdf]"
};

namespace {
void
EfbConnectionsTest3() {
   EFBConnections<Socket> connections;
   auto                   first  = std::make_shared<Socket>();
   auto                   second = std::make_shared<Socket>();
   connections.Add(FIRST_CONNECTION_ID, first);
   connections.Send(FIRST_REQUESTER_ID, Batch());
   auto const first_token = first->messages_.back().id_;
   connections.Add(SECOND_CONNECTION_ID, second);
   connections.Send(FIRST_REQUESTER_ID, MakeBlob("first"));
   REQUIRE(second->messages_.empty());
   connections.Send(SECOND_REQUESTER_ID, Batch());
   auto const second_token = first->messages_.back().id_;
   CHECK(first_token != second_token);
   connections.Send(SECOND_REQUESTER_ID, MakeBlob("second"));
   CHECK(second->messages_.size() == 2);
   CHECK(std::get<ws::msg::PdfBlob>(second->messages_.back().content_).data_ == "second");
   CHECK(connections.Processed(FIRST_CONNECTION_ID, first_token) == FIRST_REQUESTER_ID);
   CHECK_FALSE(connections.Processed(FIRST_CONNECTION_ID, second_token));
   CHECK(connections.Processed(SECOND_CONNECTION_ID, second_token) == SECOND_REQUESTER_ID);
}
}  // namespace

test_support::Registrar<&EfbConnectionsTest3> const EFB_CONNECTIONS_TEST3_REGISTRAR{
  "server/tests/EFBConnectionsTest.cpp",
  104,
  "PDF batches snapshot recipients and keep simultaneous requesters separate",
  "[efb][pdf]"
};

namespace {
void
EfbConnectionsTest4() {
   EFBConnections<Socket> connections;
   auto                   first  = std::make_shared<Socket>();
   auto                   second = std::make_shared<Socket>();
   connections.Add(FIRST_CONNECTION_ID, first);
   connections.Add(SECOND_CONNECTION_ID, second);
   connections.Send(FIRST_REQUESTER_ID, Batch());
   auto const token = first->messages_.back().id_;
   connections.Remove(SECOND_CONNECTION_ID);
   connections.Send(FIRST_REQUESTER_ID, MakeBlob("remaining"));
   CHECK(std::get<ws::msg::PdfBlob>(first->messages_.back().content_).data_ == "remaining");
   CHECK_FALSE(connections.Processed(FIRST_CONNECTION_ID, token));
   connections.Send(FIRST_REQUESTER_ID, Batch());
   auto const retry = first->messages_.back().id_;
   CHECK(connections.Processed(FIRST_CONNECTION_ID, retry) == FIRST_REQUESTER_ID);
   connections.Send(FIRST_REQUESTER_ID, Batch());
   auto const abandoned = first->messages_.back().id_;
   connections.RemoveRequester(FIRST_REQUESTER_ID);
   CHECK_FALSE(connections.Processed(FIRST_CONNECTION_ID, abandoned));
}
}  // namespace

test_support::Registrar<&EfbConnectionsTest4> const EFB_CONNECTIONS_TEST4_REGISTRAR{
  "server/tests/EFBConnectionsTest.cpp",
  128,
  "Interrupted PDF uploads cannot report success or contaminate retries",
  "[efb][pdf]"
};

namespace {
void
EfbConnectionsTest5() {
   EFBConnections<Socket> connections;
   auto                   first  = std::make_shared<Socket>();
   auto                   second = std::make_shared<Socket>();
   connections.Add(FIRST_CONNECTION_ID, first);
   connections.Add(SECOND_CONNECTION_ID, second);
   connections.Send(FIRST_REQUESTER_ID, Batch());
   auto const token = first->messages_.back().id_;
   CHECK_FALSE(connections.Processed(FIRST_CONNECTION_ID, token));
   connections.Remove(FIRST_CONNECTION_ID);
   CHECK(connections.Processed(SECOND_CONNECTION_ID, token) == FIRST_REQUESTER_ID);
}
}  // namespace

test_support::Registrar<&EfbConnectionsTest5> const EFB_CONNECTIONS_TEST5_REGISTRAR{
  "server/tests/EFBConnectionsTest.cpp",
  149,
  "Disconnecting an acknowledged EFB does not fail the remaining recipients",
  "[efb][pdf]"
};
